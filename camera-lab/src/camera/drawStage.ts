import { detectionService } from '../detection/detectionService'
import type { DetectionFrameResult } from '../shared/types'
import { cameraService } from './cameraService'
import { createPreviewTransform, type PreviewTransform } from './previewTransform'
import { isPreviewMirrored, previewFit } from './previewSettings'
import { tapPoint } from './tapState'

const MAX_AGE_MS = 1500
const COLOR = '#7cffb2'

/**
 * Draws detection results and the tapped point for a check by the owner. No guidance.
 * Returns true if a detection result is visible, so that the caller can check its age again.
 */
export function drawStage(canvas: HTMLCanvasElement, validSince: number): boolean {
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  const ratio = window.devicePixelRatio || 1
  const pixelWidth = Math.round(width * ratio)
  const pixelHeight = Math.round(height * ratio)
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight
  const c = canvas.getContext('2d')
  if (!c) return false
  c.setTransform(ratio, 0, 0, ratio, 0, 0)
  c.clearRect(0, 0, width, height)

  const camera = cameraService.getSnapshot()
  const video = cameraService.getVideo()
  if (camera.status !== 'live' || !video) return false
  const t = createPreviewTransform({
    videoWidth: video.videoWidth,
    videoHeight: video.videoHeight,
    boxWidth: width,
    boxHeight: height,
    fit: previewFit.getSnapshot(),
    mirrored: isPreviewMirrored(camera, cameraService.getTrack()),
  })
  if (!t) return false

  const { status, lastResult } = detectionService.getSnapshot()
  const fresh =
    status === 'running' &&
    lastResult !== null &&
    lastResult.timestampMs >= validSince &&
    performance.now() - lastResult.timestampMs < MAX_AGE_MS + 2 * lastResult.inferenceMs
  if (fresh) drawResult(c, t, lastResult, width)

  const tap = tapPoint.getSnapshot()
  if (tap) {
    const p = t.toBox(tap)
    c.strokeStyle = '#ffcb6b'
    c.lineWidth = 2
    c.beginPath()
    c.arc(p.x, p.y, 14, 0, Math.PI * 2)
    c.moveTo(p.x - 20, p.y)
    c.lineTo(p.x + 20, p.y)
    c.moveTo(p.x, p.y - 20)
    c.lineTo(p.x, p.y + 20)
    c.stroke()
  }
  return fresh
}

function drawResult(c: CanvasRenderingContext2D, t: PreviewTransform, result: DetectionFrameResult, boxWidth: number): void {
  c.fillStyle = COLOR
  c.strokeStyle = COLOR
  c.lineWidth = 2
  if (result.model !== 'object') {
    const radius = result.model === 'face' ? 1.2 : 3.5
    for (const points of result.model === 'face' ? result.faces : result.poses)
      for (const point of points) {
        const p = t.toBox(point)
        c.fillRect(p.x - radius, p.y - radius, radius * 2, radius * 2)
      }
    return
  }
  c.font = '600 14px -apple-system, system-ui, sans-serif'
  c.textBaseline = 'top'
  for (const { label, score, box } of result.objects) {
    const a = t.toBox(box)
    const b = t.toBox({ x: box.x + box.width, y: box.y + box.height })
    // A mirrored preview swaps left and right.
    const left = Math.min(a.x, b.x)
    c.strokeRect(left, a.y, Math.abs(b.x - a.x), b.y - a.y)
    const text = `${label} ${Math.round(score * 100)}%`
    const textWidth = c.measureText(text).width + 8
    const x = Math.max(0, Math.min(left, boxWidth - textWidth))
    const y = Math.max(0, a.y)
    c.fillStyle = 'rgba(0, 0, 0, 0.75)'
    c.fillRect(x, y, textWidth, 20)
    c.fillStyle = COLOR
    c.fillText(text, x + 4, y + 3)
  }
}
