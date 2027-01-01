import { withVisibleTimeout } from '../shared/visibleTimeout'
import { exactError } from '../shared/errors'
import { Observable } from '../shared/observable'
import { analysisSize, analyzeRgba, clippedMask, type ExposureStats } from './analyze'
import { EXPOSURE_CONFIG as C } from './config'
import type { ExposureReply, ExposureRequest } from './messages'

export interface ExposureSnapshot {
  running: boolean
  host: 'worker' | 'main-thread' | null
  stats: ExposureStats | null
  /** performance.now() of the last analysed frame. */
  statsAtMs: number | null
  analysisMs: number | null
  /** RGBA mask of clipped highlights with the size of stats, if the overlay is on. */
  mask: Uint8ClampedArray<ArrayBuffer> | null
  overlay: boolean
  notes: string[]
  error: string | null
}

type Drawable = HTMLVideoElement | HTMLImageElement

function sourceSize(source: Drawable) {
  return source instanceof HTMLVideoElement
    ? analysisSize(source.videoWidth, source.videoHeight, C.analysisWidth)
    : analysisSize(source.naturalWidth, source.naturalHeight, C.analysisWidth)
}

let scratch: HTMLCanvasElement | null = null

/** Synchronous analysis on the main thread, on a small copy only. */
export function analyzeNow(source: Drawable, wantMask = false): { stats: ExposureStats; mask: Uint8ClampedArray<ArrayBuffer> | null } | null {
  const size = sourceSize(source)
  if (!size) return null
  scratch ??= document.createElement('canvas')
  if (scratch.width !== size.width || scratch.height !== size.height) {
    scratch.width = size.width
    scratch.height = size.height
  }
  const ctx = scratch.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('No 2D context')
  ctx.drawImage(source, 0, 0, size.width, size.height)
  const { data } = ctx.getImageData(0, 0, size.width, size.height)
  return { stats: analyzeRgba(data, size.width, size.height, C), mask: wantMask ? clippedMask(data, C) : null }
}

/** Downscaled analysis of a captured photo. The original blob is not changed. */
export async function analyzePhoto(blob: Blob): Promise<ExposureStats> {
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const result = analyzeNow(img)
    if (!result) throw new Error('The photo has no size')
    return result.stats
  } finally {
    URL.revokeObjectURL(url)
  }
}

class ExposureService extends Observable<ExposureSnapshot> {
  private worker: Worker | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private run = 0
  private nextId = 0
  private sampleListeners = new Set<(analysisMs: number) => void>()

  constructor() {
    super({ running: false, host: null, stats: null, statsAtMs: null, analysisMs: null, mask: null, overlay: false, notes: [], error: null })
  }

  /** Called once for each finished analysis. */
  onSample(listener: (analysisMs: number) => void): () => void {
    this.sampleListeners.add(listener)
    return () => this.sampleListeners.delete(listener)
  }

  setOverlay(overlay: boolean): void {
    this.update(overlay ? { overlay } : { overlay, mask: null })
  }

  start(getVideo: () => HTMLVideoElement | null): void {
    this.stop()
    const run = ++this.run
    let host: 'worker' | 'main-thread' = 'main-thread'
    const notes: string[] = []
    try {
      if (typeof OffscreenCanvas === 'undefined') throw new Error('OffscreenCanvas is not available')
      this.worker = new Worker(new URL('./exposure.worker.ts', import.meta.url), { type: 'module' })
      host = 'worker'
    } catch (error) {
      notes.push(`Worker not used. ${exactError(error)}`)
    }
    this.update({ running: true, host, notes, error: null, stats: null, statsAtMs: null, analysisMs: null, mask: null })

    const tick = async () => {
      if (run !== this.run) return
      const began = performance.now()
      const video = getVideo()
      // A new stream has no frame yet, and a hidden page gives no new frames.
      if (video && video.readyState >= 2 && !video.paused && document.visibilityState === 'visible') await this.analyze(video, run)
      if (run !== this.run) return
      this.timer = setTimeout(tick, Math.max(0, 1000 / C.analysesPerSecond - (performance.now() - began)))
    }
    void tick()
  }

  stop(): void {
    this.run++
    clearTimeout(this.timer)
    this.worker?.terminate()
    this.worker = null
    if (this.getSnapshot().running) this.update({ running: false, mask: null })
  }

  private async analyze(video: HTMLVideoElement, run: number): Promise<void> {
    const wantMask = this.getSnapshot().overlay
    try {
      let result: { stats: ExposureStats; mask: Uint8ClampedArray<ArrayBuffer> | null; ms: number } | null = null
      if (this.worker) {
        try {
          result = await withVisibleTimeout(
            this.inWorker(this.worker, video, wantMask),
            C.workerTimeoutMs,
            () => new Error('The exposure worker did not answer in time'),
          )
        } catch (error) {
          if (run !== this.run) return
          this.worker.terminate()
          this.worker = null
          this.update({ host: 'main-thread', notes: [...this.getSnapshot().notes, `Worker failed, main thread used. ${exactError(error)}`] })
        }
      }
      if (run !== this.run) return
      if (!result) {
        const t0 = performance.now()
        const now = analyzeNow(video, wantMask)
        if (!now) return
        result = { ...now, ms: performance.now() - t0 }
      }
      this.update({
        stats: result.stats,
        statsAtMs: performance.now(),
        analysisMs: result.ms,
        mask: this.getSnapshot().overlay ? result.mask : null,
        error: null,
      })
      for (const listener of this.sampleListeners) listener(result.ms)
    } catch (error) {
      if (run === this.run) this.update({ error: exactError(error) })
    }
  }

  private async inWorker(worker: Worker, video: HTMLVideoElement, wantMask: boolean) {
    const size = sourceSize(video)
    if (!size) throw new Error('The video has no size')
    const bitmap = await createImageBitmap(video, { resizeWidth: size.width, resizeHeight: size.height })
    const id = ++this.nextId
    return new Promise<{ stats: ExposureStats; mask: Uint8ClampedArray<ArrayBuffer> | null; ms: number }>((resolve, reject) => {
      const done = () => {
        worker.removeEventListener('message', onMessage)
        worker.removeEventListener('error', onError)
      }
      const onMessage = (event: MessageEvent<ExposureReply>) => {
        const reply = event.data
        if (reply.id !== id) return
        done()
        if ('error' in reply) reject(new Error(reply.error))
        else resolve({ stats: reply.stats, mask: reply.mask ? new Uint8ClampedArray(reply.mask) : null, ms: reply.ms })
      }
      const onError = (event: ErrorEvent) => {
        done()
        reject(new Error(event.message || 'The exposure worker did not load'))
      }
      worker.addEventListener('message', onMessage)
      worker.addEventListener('error', onError)
      worker.postMessage({ id, bitmap, wantMask } satisfies ExposureRequest, [bitmap])
    })
  }
}

export const exposureService = new ExposureService()
