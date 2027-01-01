import { cameraService } from '../camera/cameraService'
import { round } from '../diagnostics/stats'
import { getLabState, recordTest } from '../diagnostics/store'
import { onCapture, onCaptureStart } from '../shared/captureEvents'
import { exactError } from '../shared/errors'
import { Observable } from '../shared/observable'
import type { CameraFacing, CaptureResult, MeasurementRow } from '../shared/types'
import { compareExposure, type ExposureStats } from './analyze'
import { analyzeNow, analyzePhoto } from './exposureService'

const MAX_ROWS = 20
let liveAtCapture: { stats: ExposureStats; atMs: number; facing: CameraFacing } | null = null

export const photoComparison = new Observable<{ last: MeasurementRow | null; error: string | null }>({ last: null, error: null })

async function compare(result: CaptureResult): Promise<void> {
  if (!result.blob) return
  // A frame from the other camera shows another scene.
  // A photo from the Apple Camera app has no live frame at all.
  const live = result.method !== 'D-apple-camera' && liveAtCapture?.facing === result.facing ? liveAtCapture : null
  const ageMs = live ? performance.now() - live.atMs : null
  try {
    const photo = await analyzePhoto(result.blob)
    const diff = live ? compareExposure(live.stats, photo) : null
    const row: MeasurementRow = {
      method: result.method,
      variant: result.variant,
      camera: result.facing,
      profile: result.profile,
      liveMean: round(live?.stats.mean ?? null),
      photoMean: round(photo.mean),
      meanChange: round(diff?.mean ?? null),
      liveNearBlackPct: round(live?.stats.nearBlackPct ?? null),
      photoNearBlackPct: round(photo.nearBlackPct),
      liveNearWhitePct: round(live?.stats.nearWhitePct ?? null),
      photoNearWhitePct: round(photo.nearWhitePct),
      liveClippedPct: round(live?.stats.clippedPct ?? null),
      photoClippedPct: round(photo.clippedPct),
      histogramOverlap: round(diff?.histogramOverlap ?? null, 2),
      liveFrameAgeSeconds: ageMs === null ? null : round(ageMs / 1000),
    }
    const lab = getLabState()
    const old = lab.results[lab.context]['exposure-photo']?.measurements.comparisons
    recordTest('exposure-photo', {
      ...(diff ? { status: 'pass' as const } : {}),
      measurements: { comparisons: [...(Array.isArray(old) ? old : []), row].slice(-MAX_ROWS) },
      errors: [],
    })
    photoComparison.set({ last: row, error: null })
  } catch (error) {
    const exact = exactError(error)
    photoComparison.update({ error: exact })
    recordTest('exposure-photo', { status: 'fail', errors: [exact] })
  }
}

let installed = false
/** Listens to all captures in the app. Safe to call more than once. */
export function installPhotoComparison(): void {
  if (installed) return
  installed = true
  onCaptureStart(() => {
    liveAtCapture = null
    try {
      const video = cameraService.getVideo()
      const { status, request } = cameraService.getSnapshot()
      if (!video || !request || status !== 'live') return
      const now = analyzeNow(video)
      if (now) liveAtCapture = { stats: now.stats, atMs: performance.now(), facing: request.facing }
    } catch {
      // The comparison is extra information. It must never stop a capture.
    }
  })
  onCapture(compare)
}
