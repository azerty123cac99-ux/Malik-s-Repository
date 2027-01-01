import { exactError } from '../shared/errors'
import type { CameraFacing, CaptureResult, MeasurementRow, StreamProfileId } from '../shared/types'
import { toSafeRow } from '../camera/trackInfo'
import { finishWithBlob } from './finish'
import { newResult } from './result'
import { withTimeout } from './timeout'

const TIMEOUT_MS = 10_000

export type PhotoVariant = 'max-size' | 'no-size'

export interface PhotoCapabilityResult {
  capabilities: PhotoCapabilities | null
  row: MeasurementRow | null
  error: string | null
}

export const takePhotoFeatures = () => ({
  imageCapture: typeof ImageCapture === 'function',
  takePhoto: typeof ImageCapture === 'function' && typeof ImageCapture.prototype.takePhoto === 'function',
})

export async function readPhotoCapabilities(track: MediaStreamTrack): Promise<PhotoCapabilityResult> {
  try {
    const capture = new ImageCapture(track)
    if (typeof capture.getPhotoCapabilities !== 'function') return { capabilities: null, row: null, error: 'getPhotoCapabilities is missing' }
    const capabilities = await withTimeout(capture.getPhotoCapabilities(), TIMEOUT_MS, 'getPhotoCapabilities')
    return { capabilities, row: capabilitiesRow(capabilities), error: null }
  } catch (error) {
    return { capabilities: null, row: null, error: exactError(error) }
  }
}

/** The values are interface attributes, so Object.entries cannot see them on every browser. */
function capabilitiesRow(c: PhotoCapabilities): MeasurementRow {
  const range = (r: MediaSettingsRange | undefined) => (r ? { min: r.min, max: r.max, step: r.step } : undefined)
  return toSafeRow({
    imageWidth: range(c.imageWidth),
    imageHeight: range(c.imageHeight),
    fillLightMode: c.fillLightMode ? Array.from(c.fillLightMode) : undefined,
    redEyeReduction: c.redEyeReduction,
  })
}

/** Method A. Asks the browser for a still photo from the live track. */
export async function captureTakePhoto(
  track: MediaStreamTrack,
  variant: PhotoVariant,
  facing: CameraFacing,
  profile: StreamProfileId,
  photo: PhotoCapabilityResult,
  onStart: () => void,
): Promise<CaptureResult> {
  const result: CaptureResult = { ...newResult('A-takePhoto', facing, profile), variant }
  let settings: PhotoSettings | undefined
  if (variant === 'max-size') {
    const width = photo.capabilities?.imageWidth?.max
    const height = photo.capabilities?.imageHeight?.max
    if (!width || !height) return { ...result, outcome: 'unsupported', error: `The browser gives no maximum photo size. ${photo.error ?? ''}`.trim() }
    settings = { imageWidth: width, imageHeight: height }
    result.requestedWidth = width
    result.requestedHeight = height
  }
  onStart()
  const startedAt = performance.now()
  try {
    const capture = new ImageCapture(track)
    const blob = await withTimeout(settings ? capture.takePhoto(settings) : capture.takePhoto(), TIMEOUT_MS, 'takePhoto')
    result.captureMs = Math.round(performance.now() - startedAt)
    return await finishWithBlob(result, blob)
  } catch (error) {
    return { ...result, outcome: 'error', error: exactError(error), captureMs: Math.round(performance.now() - startedAt) }
  }
}
