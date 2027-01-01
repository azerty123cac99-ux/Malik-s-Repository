import { canvasToJpeg, freeCanvas } from './canvas'
import { loadImage } from './decode'

/** Known WebKit limit for one canvas on older versions: 16,777,216 pixels. Newer versions can allow more. */
const SAFE_AREA = 16_777_216
const SMALL_AREA = 5_000_000

/** Sizes to try: the original size first, then smaller ones with the same shape. */
export function canvasSizes(width: number, height: number): Array<{ width: number; height: number }> {
  const sizes = [{ width, height }]
  for (const area of [SAFE_AREA, SMALL_AREA]) {
    if (width * height <= area) continue
    const scale = Math.sqrt(area / (width * height))
    sizes.push({ width: Math.floor(width * scale), height: Math.floor(height * scale) })
  }
  return sizes
}

export interface MirroredPhoto {
  blob: Blob
  width: number
  height: number
  /** True if the canvas limit forced a smaller size. */
  reduced: boolean
}

/** Makes a second, mirrored JPEG. The original blob is only read. Rejects if no size works. */
export async function mirrorPhoto(original: Blob): Promise<MirroredPhoto> {
  const { image, dispose } = await loadImage(original)
  let lastError: unknown = new Error('No canvas size worked')
  try {
    const full = { width: image.naturalWidth, height: image.naturalHeight }
    for (const { width, height } of canvasSizes(full.width, full.height)) {
      const canvas = document.createElement('canvas')
      try {
        canvas.width = width
        canvas.height = height
        const context = canvas.getContext('2d')
        if (!context) throw new Error(`No 2D canvas at ${width} x ${height}`)
        context.translate(width, 0)
        context.scale(-1, 1)
        context.drawImage(image, 0, 0, width, height)
        // A canvas above the limit can stay empty without an error. A JPEG photo has no transparent pixel.
        if (context.getImageData(width >> 1, height >> 1, 1, 1).data[3] === 0) throw new Error(`The canvas stayed empty at ${width} x ${height}`)
        const blob = await canvasToJpeg(canvas)
        return { blob, width, height, reduced: width !== full.width }
      } catch (error) {
        lastError = error
      } finally {
        freeCanvas(canvas)
      }
    }
    throw lastError
  } finally {
    dispose()
  }
}
