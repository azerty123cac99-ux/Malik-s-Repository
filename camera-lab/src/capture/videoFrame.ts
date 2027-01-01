import { exactError } from '../shared/errors'
import type { CameraFacing, CaptureResult, StreamProfileId } from '../shared/types'
import { canvasToJpeg, freeCanvas } from './canvas'
import { finishWithBlob } from './finish'
import { newResult } from './result'

/** Method B. Copies the current video frame at its full size. Not mirrored. */
export async function captureVideoFrame(video: HTMLVideoElement, facing: CameraFacing, profile: StreamProfileId, onStart: () => void): Promise<CaptureResult> {
  const result = newResult('B-video-frame', facing, profile)
  const canvas = document.createElement('canvas')
  const startedAt = performance.now()
  try {
    const { videoWidth, videoHeight } = video
    if (!videoWidth || !videoHeight) throw new Error('The video has no size yet')
    result.requestedWidth = videoWidth
    result.requestedHeight = videoHeight
    canvas.width = videoWidth
    canvas.height = videoHeight
    const context = canvas.getContext('2d', { alpha: false })
    if (!context) throw new Error(`No 2D canvas at ${videoWidth} x ${videoHeight}`)
    onStart()
    context.drawImage(video, 0, 0)
    const blob = await canvasToJpeg(canvas)
    result.captureMs = Math.round(performance.now() - startedAt)
    freeCanvas(canvas)
    return await finishWithBlob(result, blob)
  } catch (error) {
    return { ...result, outcome: 'error', error: exactError(error) }
  } finally {
    freeCanvas(canvas)
  }
}
