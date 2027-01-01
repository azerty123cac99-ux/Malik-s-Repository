import type { CameraFacing, MeasurementRow } from '../shared/types'

export function facingFromMode(mode: string | undefined): CameraFacing | null {
  if (mode === 'user') return 'front'
  if (mode === 'environment') return 'rear'
  return null
}

export function facingFromTrack(track: MediaStreamTrack | null): CameraFacing | null {
  return facingFromMode(track?.getSettings?.().facingMode)
}

const PRIVATE_KEY = /^(deviceId|groupId)$/

/** Settings or capabilities as short text, without the camera IDs. */
export function toSafeRow(input: object): MeasurementRow {
  const row: MeasurementRow = {}
  for (const [key, value] of Object.entries(input) as Array<[string, unknown]>) {
    if (PRIVATE_KEY.test(key) || value === undefined) continue
    if (Array.isArray(value)) row[key] = value.map(String).join(', ') || 'none'
    else if (typeof value === 'object' && value !== null) {
      const { min, max, step } = value as { min?: unknown; max?: unknown; step?: unknown }
      row[key] = min === undefined && max === undefined ? JSON.stringify(value) : `${String(min)} to ${String(max)}${step === undefined ? '' : `, step ${String(step)}`}`
    } else if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') row[key] = value
  }
  return row
}

export const sizeText = (width: number | null | undefined, height: number | null | undefined): string | null =>
  width && height ? `${width} x ${height}` : null

export interface TrackInfo {
  settings: MeasurementRow
  /** Null if getCapabilities is missing. */
  capabilities: MeasurementRow | null
  videoWidth: number
  videoHeight: number
  readyState: string
  muted: boolean
}

export function readTrackInfo(track: MediaStreamTrack | null, video: HTMLVideoElement | null): TrackInfo | null {
  if (!track) return null
  return {
    settings: toSafeRow(track.getSettings?.() ?? {}),
    capabilities: typeof track.getCapabilities === 'function' ? toSafeRow(track.getCapabilities()) : null,
    videoWidth: video?.videoWidth ?? 0,
    videoHeight: video?.videoHeight ?? 0,
    readyState: track.readyState,
    muted: track.muted,
  }
}
