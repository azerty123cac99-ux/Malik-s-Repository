import { exactError } from '../shared/errors'
import { BITMAP_TIMEOUT_MS, FRAME_LONGEST_SIDE } from './config'
import { targetFrameSize } from './frameLogic'
import type { FrameImage } from './protocol'
import { withVisibleTimeout } from '../shared/visibleTimeout'

/** Calls back for each new frame of the video. Returns a stop function. */
export function watchFrames(video: HTMLVideoElement, onFrame: (presentedFrames: number | null) => void): () => void {
  const hasVideoCallback = typeof video.requestVideoFrameCallback === 'function'
  let handle = 0
  let lastTime = -1

  const arm = () => {
    if (hasVideoCallback) {
      handle = video.requestVideoFrameCallback((_now, metadata) => {
        arm()
        onFrame(metadata.presentedFrames ?? null)
      })
    } else {
      handle = requestAnimationFrame(() => {
        arm()
        if (video.readyState < 2 || video.currentTime === lastTime) return
        lastTime = video.currentTime
        onFrame(null)
      })
    }
  }
  const disarm = () => (hasVideoCallback ? video.cancelVideoFrameCallback(handle) : cancelAnimationFrame(handle))
  // A waiting callback can get lost while the page is in the background.
  const rearm = () => {
    if (document.visibilityState !== 'visible') return
    disarm()
    arm()
  }
  arm()
  document.addEventListener('visibilitychange', rearm)
  return () => {
    document.removeEventListener('visibilitychange', rearm)
    disarm()
  }
}

/** Makes small copies of the current video frame. Changes to a canvas if the direct way fails. */
export class FrameGrabber {
  private useCanvas = typeof createImageBitmap !== 'function'
  private canvas: HTMLCanvasElement | null = null
  private readonly onNote: (note: string) => void

  constructor(onNote: (note: string) => void) {
    this.onNote = onNote
  }

  /** Null while the video has no size. */
  async grab(video: HTMLVideoElement): Promise<FrameImage | null> {
    const size = targetFrameSize(video.videoWidth, video.videoHeight, FRAME_LONGEST_SIDE)
    if (!size) return null
    if (!this.useCanvas) {
      try {
        return await this.direct(video, size)
      } catch (error) {
        this.useCanvas = true
        this.onNote(`Frames go through a small canvas, because createImageBitmap(video) failed: ${exactError(error)}`)
      }
    }
    return this.viaCanvas(video, size)
  }

  private async direct(video: HTMLVideoElement, size: { width: number; height: number }): Promise<ImageBitmap> {
    let late = false
    const pending = createImageBitmap(video, { resizeWidth: size.width, resizeHeight: size.height, resizeQuality: 'low' })
    pending.then(
      (bitmap) => {
        if (late) bitmap.close()
      },
      () => {},
    )
    const bitmap = await withVisibleTimeout(pending, BITMAP_TIMEOUT_MS, () => {
      late = true
      return new Error(`no answer after ${BITMAP_TIMEOUT_MS / 1000} s`)
    })
    if (bitmap.width === size.width && bitmap.height === size.height) return bitmap
    const actual = `${bitmap.width} x ${bitmap.height}`
    bitmap.close()
    throw new Error(`asked for ${size.width} x ${size.height}, got ${actual}`)
  }

  private viaCanvas(video: HTMLVideoElement, size: { width: number; height: number }): ImageData {
    const canvas = (this.canvas ??= document.createElement('canvas'))
    if (canvas.width !== size.width || canvas.height !== size.height) Object.assign(canvas, size)
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('No 2D canvas context for the camera frame')
    context.drawImage(video, 0, 0, size.width, size.height)
    // ImageData is a plain copy. It avoids a second ImageBitmap path that could fail too.
    return context.getImageData(0, 0, size.width, size.height)
  }
}
