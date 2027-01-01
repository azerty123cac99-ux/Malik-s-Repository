import { exactError } from '../shared/errors'

const EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic', 'image/heif': 'heif', 'image/webp': 'webp' }

export function fileName(mimeType: string, mirrored: boolean, now = new Date()): string {
  const stamp = now.toISOString().slice(0, 19).replace(/[T:]/g, '-')
  return `camera-lab-${stamp}${mirrored ? '-mirrored' : ''}.${EXTENSIONS[mimeType] ?? 'img'}`
}

/** Prepare this before the tap. The bytes are the same as in the blob. */
export function prepareFile(blob: Blob, mirrored: boolean): File {
  return new File([blob], fileName(blob.type, mirrored), { type: blob.type })
}

/** Null if the browser can share this file. Otherwise the reason. */
export function shareProblem(file: File): string | null {
  if (typeof navigator.share !== 'function') return 'navigator.share is missing'
  if (typeof navigator.canShare !== 'function') return 'navigator.canShare is missing'
  try {
    return navigator.canShare({ files: [file] }) ? null : `The browser cannot share this file type (${file.type || 'no type'})`
  } catch (error) {
    return exactError(error)
  }
}

export type ShareOutcome = { kind: 'done' } | { kind: 'cancelled' } | { kind: 'error'; exact: string }

export function shareErrorOutcome(error: unknown): ShareOutcome {
  const name = (error as { name?: unknown } | null)?.name
  return name === 'AbortError' ? { kind: 'cancelled' } : { kind: 'error', exact: exactError(error) }
}

/** Call it directly in the tap handler. navigator.share runs before this function returns. */
export function shareFile(file: File): Promise<ShareOutcome> {
  try {
    return navigator.share({ files: [file] }).then(() => ({ kind: 'done' }) as const, shareErrorOutcome)
  } catch (error) {
    return Promise.resolve(shareErrorOutcome(error))
  }
}
