import { createPreviewTransform, type PreviewGeometry } from './previewTransform'

/** Inverse of createPreviewTransform().toBox(). Null outside the image or without a video. */
export function boxToImage(geometry: PreviewGeometry, tap: { x: number; y: number }): { x: number; y: number } | null {
  const t = createPreviewTransform(geometry)
  if (!t || tap.x < 0 || tap.y < 0 || tap.x > geometry.boxWidth || tap.y > geometry.boxHeight) return null
  const px = geometry.mirrored ? geometry.boxWidth - tap.x : tap.x
  const x = (px - t.offsetX) / (geometry.videoWidth * t.scale)
  const y = (tap.y - t.offsetY) / (geometry.videoHeight * t.scale)
  return x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y } : null
}
