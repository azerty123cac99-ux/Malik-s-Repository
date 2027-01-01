import { analyzeRgba, clippedMask } from './analyze'
import { EXPOSURE_CONFIG } from './config'
import type { ExposureReply, ExposureRequest } from './messages'

declare const self: DedicatedWorkerGlobalScope
let canvas: OffscreenCanvas | null = null

self.onmessage = (event: MessageEvent<ExposureRequest>) => {
  const { id, bitmap, wantMask } = event.data
  try {
    const t0 = performance.now()
    const { width, height } = bitmap
    canvas ??= new OffscreenCanvas(width, height)
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('No 2D context in the worker')
    ctx.drawImage(bitmap, 0, 0)
    const { data } = ctx.getImageData(0, 0, width, height)
    const stats = analyzeRgba(data, width, height, EXPOSURE_CONFIG)
    const mask = wantMask ? clippedMask(data, EXPOSURE_CONFIG).buffer : null
    self.postMessage({ id, stats, mask, ms: performance.now() - t0 } satisfies ExposureReply, mask ? [mask] : [])
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? `${error.name}: ${error.message}` : String(error) } satisfies ExposureReply)
  } finally {
    bitmap.close()
  }
}
