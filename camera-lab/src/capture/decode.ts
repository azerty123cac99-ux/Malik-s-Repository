import { withTimeout } from './timeout'

/** Loads a photo through an image element. Call dispose() when it is not needed any more. */
export async function loadImage(blob: Blob): Promise<{ image: HTMLImageElement; dispose(): void }> {
  const url = URL.createObjectURL(blob)
  const image = new Image()
  const dispose = () => {
    image.removeAttribute('src')
    URL.revokeObjectURL(url)
  }
  try {
    image.src = url
    await withTimeout(image.decode(), 15_000, 'Image decode')
    return { image, dispose }
  } catch (error) {
    dispose()
    throw error
  }
}

/** Real upright size of the photo, without a full-size canvas. */
export async function decodedSize(blob: Blob): Promise<{ width: number; height: number }> {
  const { image, dispose } = await loadImage(blob)
  const size = { width: image.naturalWidth, height: image.naturalHeight }
  dispose()
  return size
}
