/**
 * Pure geometry that puts a point of the video frame on the preview box.
 * It uses the same object-fit crop and the same mirror as the CSS of the video.
 */
export type ObjectFit = 'cover' | 'contain'

export interface PreviewGeometry {
  videoWidth: number
  videoHeight: number
  boxWidth: number
  boxHeight: number
  fit: ObjectFit
  /** True if the preview has transform: scaleX(-1). */
  mirrored: boolean
}

export interface PreviewTransform {
  scale: number
  offsetX: number
  offsetY: number
  /** Normalised frame point (0..1, non-mirrored) to CSS pixels in the box. */
  toBox(point: { x: number; y: number }): { x: number; y: number }
}

export function createPreviewTransform(g: PreviewGeometry): PreviewTransform | null {
  if (!(g.videoWidth > 0 && g.videoHeight > 0 && g.boxWidth > 0 && g.boxHeight > 0)) return null
  const scaleX = g.boxWidth / g.videoWidth
  const scaleY = g.boxHeight / g.videoHeight
  const scale = g.fit === 'cover' ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY)
  const offsetX = (g.boxWidth - g.videoWidth * scale) / 2
  const offsetY = (g.boxHeight - g.videoHeight * scale) / 2
  return {
    scale,
    offsetX,
    offsetY,
    toBox({ x, y }) {
      const px = offsetX + x * g.videoWidth * scale
      const py = offsetY + y * g.videoHeight * scale
      return { x: g.mirrored ? g.boxWidth - px : px, y: py }
    },
  }
}
