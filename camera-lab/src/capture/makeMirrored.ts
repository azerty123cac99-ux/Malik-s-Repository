import { recordTest } from '../diagnostics/store'
import { Observable } from '../shared/observable'
import { exactError } from '../shared/errors'
import { JPEG_QUALITY } from './canvas'
import { setMirrored, type StoredCapture } from './captureStore'
import { mirrorPhoto } from './mirror'

/** Off by default: the normal saved photo is the original, not mirrored. */
export const mirrorExport = new Observable(false)

export const MIRROR_QUESTION = 'Does the second photo look like the front preview (mirrored)?'

/** Makes the mirrored copy and writes the numbers to the mirror test. */
export async function makeMirrored(item: StoredCapture): Promise<string | null> {
  const original = item.result.blob
  if (!original) return 'The original photo is missing'
  const base = { Original: `${item.result.decodedWidth} x ${item.result.decodedHeight}`, 'Original bytes': original.size, 'JPEG quality': JPEG_QUALITY }
  try {
    const photo = await mirrorPhoto(original)
    setMirrored(item.result.id, photo)
    recordTest('mirror-export', {
      status: 'not-tested',
      errors: [],
      answers: { [MIRROR_QUESTION]: 'Not answered' },
      measurements: { ...base, Mirrored: `${photo.width} x ${photo.height}`, 'Mirrored bytes': photo.blob.size, 'Smaller because of canvas limit': photo.reduced },
    })
    return null
  } catch (error) {
    const exact = exactError(error)
    recordTest('mirror-export', { status: 'fail', errors: [exact], measurements: { ...base, Mirrored: null, 'Mirrored bytes': null } })
    return exact
  }
}
