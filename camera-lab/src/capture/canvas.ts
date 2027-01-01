import { withTimeout } from './timeout'

export const JPEG_QUALITY = 0.95

export async function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  const blob = await withTimeout(
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY)),
    15_000,
    'canvas.toBlob',
  )
  if (!blob) throw new Error(`canvas.toBlob gave no image (${canvas.width} x ${canvas.height})`)
  return blob
}

/** iOS keeps canvas memory for a long time. A size of 0 frees it at once. */
export function freeCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0
  canvas.height = 0
}
