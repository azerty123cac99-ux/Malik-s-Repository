import { FaceLandmarker, ObjectDetector, PoseLandmarker } from '@mediapipe/tasks-vision'
import { exactError } from '../shared/errors'
import type { DetectionDelegate, DetectionFrameResult, DetectionModelId } from '../shared/detectionData'
import { MAX_FACES, MAX_OBJECTS, MAX_POSES, MODEL_URLS, OBJECT_SCORE_THRESHOLD, WASM_BINARY_URL, WASM_LOADER_URL } from './config'
import { nextTimestamp } from './frameLogic'
import { mapObjects, mapPoints } from './mapResults'
import { HostFailure, type FrameImage, type LoadInfo } from './protocol'

/** The page gives a normal canvas element, which has the same methods. Worker types do not know it. */
export type GlCanvas = OffscreenCanvas
type FrameData =
  | { model: 'face'; faces: ReturnType<typeof mapPoints> }
  | { model: 'pose'; poses: ReturnType<typeof mapPoints> }
  | { model: 'object'; objects: ReturnType<typeof mapObjects> }

interface Task {
  run(frame: FrameImage, timestampMs: number): FrameData
  close(): void
}

export interface Runner {
  info: LoadInfo
  /** Synchronous. The caller closes the frame. */
  detect(frame: FrameImage, timestampMs: number): DetectionFrameResult
  close(): void
}

interface MediaPipeGlobals {
  ModuleFactory?: unknown
  Module?: unknown
}

/** MediaPipe copies each frame through WebGL, also with the CPU delegate. */
function requireBrowserParts(createCanvas: () => GlCanvas): void {
  if (typeof WebAssembly === 'undefined') throw new HostFailure('WebAssembly is not available')
  const probe = createCanvas().getContext('webgl2')
  if (!probe) throw new HostFailure('WebGL2 is not available')
  probe.getExtension('WEBGL_lose_context')?.loseContext()
}

async function createTask(model: DetectionModelId, delegate: DetectionDelegate, canvas: GlCanvas): Promise<Task> {
  // An empty loader path makes MediaPipe use the ModuleFactory that is already set.
  const fileset = { wasmLoaderPath: '', wasmBinaryPath: WASM_BINARY_URL }
  const common = { baseOptions: { modelAssetPath: MODEL_URLS[model], delegate }, runningMode: 'VIDEO' as const, canvas }
  if (model === 'face') {
    const task = await FaceLandmarker.createFromOptions(fileset, { ...common, numFaces: MAX_FACES })
    return {
      run: (frame, t) => ({ model, faces: mapPoints(task.detectForVideo(frame, t).faceLandmarks, false) }),
      close: () => task.close(),
    }
  }
  if (model === 'pose') {
    const task = await PoseLandmarker.createFromOptions(fileset, { ...common, numPoses: MAX_POSES })
    return {
      run(frame, t) {
        const result = task.detectForVideo(frame, t)
        const poses = mapPoints(result.landmarks, true)
        result.close()
        return { model, poses }
      },
      close: () => task.close(),
    }
  }
  const task = await ObjectDetector.createFromOptions(fileset, { ...common, maxResults: MAX_OBJECTS, scoreThreshold: OBJECT_SCORE_THRESHOLD })
  return {
    run: (frame, t) => ({ model, objects: mapObjects(task.detectForVideo(frame, t).detections, frame.width, frame.height) }),
    close: () => task.close(),
  }
}

/** Used by the worker and by the page, with the same files. */
export async function createRunner(model: DetectionModelId, delegate: DetectionDelegate, createCanvas: () => GlCanvas): Promise<Runner> {
  requireBrowserParts(createCanvas)
  const globals = globalThis as MediaPipeGlobals
  const logLines: string[] = []
  const keepLine = (line: unknown) => {
    if (logLines.length < 200) logLines.push(String(line))
  }

  const startedAt = performance.now()
  // MediaPipe cannot load the module loader on a page (it uses a classic script tag), and it
  // clears ModuleFactory after each use. So import the loader here and set the factory each time.
  const loader = (await import(/* @vite-ignore */ new URL(WASM_LOADER_URL, self.location.origin).href)) as { default: unknown }
  const canvas = createCanvas()
  let contextLost = false
  canvas.addEventListener('webglcontextlost', () => {
    contextLost = true
  })
  let task: Task
  globals.ModuleFactory = loader.default
  globals.Module = { print: keepLine, printErr: keepLine }
  try {
    task = await createTask(model, delegate, canvas)
  } catch (error) {
    throw new Error(withNativeError(exactError(error), logLines), { cause: error })
  } finally {
    globals.ModuleFactory = undefined
    globals.Module = undefined
  }
  const modelLoadMs = performance.now() - startedAt

  // A blank frame finds processor errors now, and keeps the first slow run out of the statistics.
  let lastTimestamp = 1
  const warmupAt = performance.now()
  try {
    task.run(new ImageData(64, 64), lastTimestamp)
  } catch (error) {
    try {
      task.close()
    } catch {
      // The first error is the useful one.
    }
    throw new Error(`First test inference failed. ${withNativeError(exactError(error), logLines)}`, { cause: error })
  }
  const warmupMs = Math.round(performance.now() - warmupAt)

  return {
    info: {
      modelLoadMs,
      notes: [
        `First inference on a blank frame: ${warmupMs} ms. Not in the load time or the statistics.`,
        ...delegateNotes(delegate, logLines),
      ],
    },
    detect(frame, timestampMs) {
      const { width: frameWidth, height: frameHeight } = frame
      lastTimestamp = nextTimestamp(lastTimestamp, timestampMs)
      const before = performance.now()
      const data = contextLost ? null : task.run(frame, lastTimestamp)
      const inferenceMs = performance.now() - before
      if (!data || contextLost) throw new Error('The browser stopped the WebGL context. Load the model again.')
      return { ...data, frameWidth, frameHeight, timestampMs, inferenceMs }
    },
    close: () => task.close(),
  }
}

/** The native code often writes the real reason to its log. */
function withNativeError(error: string, lines: readonly string[]): string {
  const native = lines.filter((line) => /^[EF]\d{4} |error|failed/i.test(line)).at(-1)
  return native && !error.includes(native) ? `${error} (log: ${native.slice(0, 300)})` : error
}

/** MediaPipe has no API that tells which processor runs. Its log gives part of the answer. */
function delegateNotes(delegate: DetectionDelegate, lines: readonly string[]): string[] {
  if (delegate === 'CPU') return []
  const notes = ['MediaPipe accepted the GPU setting and the first inference worked. MediaPipe does not report if every model part runs on the GPU.']
  if (lines.some((line) => /XNNPACK delegate for CPU/i.test(line)))
    notes.push('The MediaPipe log shows that at least one model part runs on the CPU (XNNPACK).')
  return notes
}
