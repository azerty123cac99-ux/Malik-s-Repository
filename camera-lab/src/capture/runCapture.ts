import { cameraService } from '../camera/cameraService'
import { previewIsAlive } from '../camera/frames'
import { facingFromTrack, sizeText } from '../camera/trackInfo'
import { getLabState, recordTest } from '../diagnostics/store'
import type { TestId } from '../diagnostics/tests'
import { emitCapture, emitCaptureStart } from '../shared/captureEvents'
import type { CameraFacing, CaptureResult, StreamProfileId } from '../shared/types'
import { methodState, type CaptureFeatures } from './fallback'
import { storeCapture } from './captureStore'
import { fileInputSupported, openNativeCamera } from './nativeCamera'
import { errorsOf, newResult, resultKey, statusOf, toRow } from './result'
import { captureTakePhoto, readPhotoCapabilities, takePhotoFeatures, type PhotoCapabilityResult } from './takePhoto'
import { captureVideoFrame } from './videoFrame'

export function readFeatures(streamLive: boolean): CaptureFeatures {
  return {
    ...takePhotoFeatures(),
    streamLive,
    canvasToBlob: typeof HTMLCanvasElement.prototype.toBlob === 'function',
    fileInput: fileInputSupported(),
  }
}

function source(): { facing: CameraFacing; profile: StreamProfileId; track: MediaStreamTrack; video: HTMLVideoElement } | string {
  const { request, status } = cameraService.getSnapshot()
  const track = cameraService.getTrack()
  const video = cameraService.getVideo()
  if (!request || !track || !video || status !== 'live') return `The camera is not live (state: ${status})`
  return { facing: facingFromTrack(track) ?? request.facing, profile: request.profile, track, video }
}

const notLive = (method: 'A-takePhoto' | 'B-video-frame', reason: string): CaptureResult => {
  const request = cameraService.getSnapshot().request
  return { ...newResult(method, request?.facing ?? 'rear', request?.profile ?? 'standard'), error: reason }
}

export const ratingQuestion = (r: CaptureResult) => `Quality: ${resultKey(r)}`

function accept(result: CaptureResult): void {
  if (result.outcome !== 'ok') return
  storeCapture(result)
  emitCapture(result)
}

export interface RunAResult {
  results: CaptureResult[]
  photo: PhotoCapabilityResult | null
}

/** Method A with the given variants, one after the other. Does not write to a test. */
export async function runMethodA(variants: ReadonlyArray<'max-size' | 'no-size'> = ['max-size', 'no-size']): Promise<RunAResult> {
  const { reason, unsupported } = methodState('A-takePhoto', readFeatures(true))
  if (unsupported) return { results: [{ ...notLive('A-takePhoto', reason ?? ''), outcome: 'unsupported' }], photo: null }
  const s = source()
  if (typeof s === 'string') return { results: [notLive('A-takePhoto', s)], photo: null }
  const photo = await readPhotoCapabilities(s.track)
  const results: CaptureResult[] = []
  for (const variant of variants) {
    let result = await captureTakePhoto(s.track, variant, s.facing, s.profile, photo, emitCaptureStart)
    if (result.outcome !== 'unsupported') result = { ...result, previewAliveAfter: await previewIsAlive(s.video, s.track) }
    accept(result)
    results.push(result)
  }
  return { results, photo }
}

/** Method B. Does not write to a test. */
export async function runMethodB(): Promise<CaptureResult> {
  const s = source()
  if (typeof s === 'string') return notLive('B-video-frame', s)
  const captured = await captureVideoFrame(s.video, s.facing, s.profile, emitCaptureStart)
  const result = { ...captured, previewAliveAfter: await previewIsAlive(s.video, s.track) }
  accept(result)
  return result
}

/** Method C. Call it directly from the tap. Does not write to a test. */
export function runMethodC(facing: CameraFacing, done: (result: CaptureResult) => void, noFileYet: () => void): void {
  openNativeCamera(facing, () => void cameraService.stop(), {
    onFile: (result) => {
      accept(result)
      done(result)
    },
    onCancel: done,
    onNoFileYet: noFileYet,
  })
}

/** Writes numbers to the test of the method. Each variant and camera has its own rows. */
export function recordCaptures(id: TestId, results: readonly CaptureResult[], photo: PhotoCapabilityResult | null = null): void {
  const status = statusOf(results)
  if (status === null) return
  const lab = getLabState()
  const old = lab.results[lab.context][id]
  const answers: Record<string, string> = {}
  const rows: Record<string, ReturnType<typeof toRow>[]> = {}
  for (const r of results) {
    rows[`Result: ${resultKey(r)}`] = [toRow(r)]
    // The old rating belongs to the old photo.
    if (old?.answers[ratingQuestion(r)]) answers[ratingQuestion(r)] = 'Not rated'
  }
  recordTest(id, {
    status,
    errors: errorsOf(results),
    answers,
    measurements: {
      ...rows,
      ...(photo ? { 'Photo capabilities': photo.row ? [photo.row] : (photo.error ?? 'Not available') } : {}),
      'Video size': sizeText(cameraService.getVideo()?.videoWidth, cameraService.getVideo()?.videoHeight),
    },
  })
}

export function testIdOf(r: CaptureResult): TestId {
  if (r.method === 'B-video-frame') return 'capture-b'
  if (r.method === 'C-native-camera') return 'capture-c'
  return r.profile === 'high' ? 'capture-a-high' : 'capture-a-standard'
}
