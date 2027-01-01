import { exactError } from '../shared/errors'
import type { CaptureResult } from '../shared/types'
import { decodedSize } from './decode'

/** Adds type, size and the real decoded dimensions to a result. The blob stays as it is. */
export async function finishWithBlob(result: CaptureResult, blob: Blob): Promise<CaptureResult> {
  const base: CaptureResult = { ...result, blob, bytes: blob.size, mimeType: blob.type || null }
  if (blob.size === 0) return { ...base, outcome: 'error', error: 'The photo is empty (0 bytes)' }
  try {
    const { width, height } = await decodedSize(blob)
    return { ...base, decodedWidth: width, decodedHeight: height, outcome: 'ok' }
  } catch (error) {
    return { ...base, outcome: 'error', error: `The photo cannot be opened. ${exactError(error)}` }
  }
}
