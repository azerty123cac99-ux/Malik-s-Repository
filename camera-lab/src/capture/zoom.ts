export interface Size {
  width: number
  height: number
}
/** zoom 1 shows the full image. cx and cy are the image point in the middle of the box (0..1). */
export interface ZoomView {
  zoom: number
  cx: number
  cy: number
}

export const MAX_ZOOM = 20
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

export const clampView = (v: ZoomView): ZoomView => ({ zoom: clamp(v.zoom, 1, MAX_ZOOM), cx: clamp(v.cx, 0, 1), cy: clamp(v.cy, 0, 1) })

/** Scale that shows the full image in the box. */
export const fitScale = (image: Size, box: Size): number => Math.min(box.width / image.width, box.height / image.height)

export function layoutImage(image: Size, box: Size, v: ZoomView) {
  const scale = fitScale(image, box) * v.zoom
  const width = image.width * scale
  const height = image.height * scale
  return { left: box.width / 2 - v.cx * width, top: box.height / 2 - v.cy * height, width, height }
}

export function panView(image: Size, box: Size, v: ZoomView, dx: number, dy: number): ZoomView {
  const l = layoutImage(image, box, v)
  return clampView({ zoom: v.zoom, cx: v.cx - dx / l.width, cy: v.cy - dy / l.height })
}

/** Changes the zoom and keeps the image point under `at` in place. */
export function zoomAt(image: Size, box: Size, v: ZoomView, zoom: number, at: { x: number; y: number }): ZoomView {
  const old = layoutImage(image, box, v)
  const px = (at.x - old.left) / old.width
  const py = (at.y - old.top) / old.height
  const next = clamp(zoom, 1, MAX_ZOOM)
  const size = layoutImage(image, box, { ...v, zoom: next })
  return clampView({ zoom: next, cx: px + (box.width / 2 - at.x) / size.width, cy: py + (box.height / 2 - at.y) / size.height })
}
