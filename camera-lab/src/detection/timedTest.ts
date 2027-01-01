import type { CameraSnapshot, DetectionSnapshot, TestStatus } from '../shared/types'
import { PERIOD_MS, STALL_MS, WARMUP_RESULTS } from './config'
import type { TimedSample } from './detectionService'
import { PeriodCollector, type ExtraCounters, type PeriodStats } from './periods'
import type { WakeLockHolder } from './wakeLock'

export interface TimedProgress {
  phase: 'warm-up' | 'measuring'
  elapsedMs: number
  durationMs: number
  /** Finished periods. */
  periods: readonly PeriodStats[]
}

export interface TimedTestOptions {
  durationMs: number
  periodMs?: number
  /** Abort it to cancel the test. */
  signal?: AbortSignal
  onProgress?: (progress: TimedProgress) => void
  /** Growing totals from other parts. Each period gets the difference. Called once per period. */
  getCounters?: () => ExtraCounters
  /** Extra reason to stop, for example lost sensors. Checked four times per second. */
  getFault?: () => string | null
}

export interface TimedTestResult {
  valid: boolean
  invalidReason: string | null
  /** True if something broke. False if the owner cancelled, left the app or changed the setup. */
  fault: boolean
  /** Periods that were measured, also when the test is invalid. */
  periods: PeriodStats[]
  total: PeriodStats | null
  /** Real results before the start of the measurement. */
  warmupResults: number
  wakeLock: string
}

/** A fault is a real finding, so it is a Fail. An interrupted test proves nothing. */
export function timedTestStatus(result: Pick<TimedTestResult, 'valid' | 'fault'>): TestStatus {
  return result.valid ? 'pass' : result.fault ? 'fail' : 'not-tested'
}

export interface TimedTestDeps {
  detection: {
    getSnapshot(): DetectionSnapshot
    subscribe(listener: () => void): () => void
    onSample(listener: (sample: TimedSample) => void): () => void
  }
  camera: { getSnapshot(): CameraSnapshot; subscribe(listener: () => void): () => void }
  isHidden(): boolean
  onHidden(listener: () => void): () => void
  wakeLock(): WakeLockHolder
  now(): number
  every(ms: number, tick: () => void): () => void
}

interface Stop {
  reason: string
  fault: boolean
}
const interrupted = (reason: string): Stop => ({ reason, fault: false })
const broken = (reason: string): Stop => ({ reason, fault: true })
const CAMERA_LOST_GRACE_MS = 1000

/** Detection must already run. Never rejects. The model load and the first results are not measured. */
export function runTimedTestWith(deps: TimedTestDeps, options: TimedTestOptions): Promise<TimedTestResult> {
  const { durationMs, periodMs = PERIOD_MS, signal, onProgress, getCounters, getFault } = options
  const { detection, camera } = deps
  return new Promise((resolve) => {
    const startDetection = detection.getSnapshot()
    const startCamera = camera.getSnapshot()
    let collector: PeriodCollector | null = null
    let measureStart = 0
    let warmupResults = 0
    let lastResultAt = deps.now()
    let finished = false
    let cameraLostAt: number | null = null
    const cleanups: Array<() => void> = []
    const wakeLock = deps.wakeLock()

    function finish(stop: Stop | null, endMs: number): void {
      if (finished) return
      finished = true
      for (const cleanup of cleanups) cleanup()
      const wakeLockText = wakeLock.describe()
      wakeLock.release()
      const periods = collector?.finish(endMs) ?? []
      const empty = stop === null && periods.some((p) => p.results === 0)
      const reason = empty ? 'One period has no detection result' : (stop?.reason ?? null)
      resolve({
        valid: reason === null,
        invalidReason: reason,
        fault: empty || (stop?.fault ?? false),
        periods,
        total: collector?.total(endMs) ?? null,
        warmupResults,
        wakeLock: wakeLockText,
      })
    }

    function stopReason(now: number): Stop | null {
      if (signal?.aborted) return interrupted('Cancelled by the owner')
      if (deps.isHidden()) return interrupted('The page was hidden')
      const cam = camera.getSnapshot()
      if (cam.request !== startCamera.request) return interrupted('The camera or stream changed')
      if (cam.status === 'idle' || cam.status === 'starting') return interrupted(`The camera stopped (${cam.status})`)
      if (cam.status !== 'live') {
        // iOS can mute the camera just before it hides the page. Wait a moment to see which one it is.
        cameraLostAt ??= now
        return now - cameraLostAt < CAMERA_LOST_GRACE_MS ? null : broken(`The camera stopped (${cam.status})`)
      }
      cameraLostAt = null
      const d = detection.getSnapshot()
      if (d.status === 'error') return broken(`The detection failed: ${d.error ?? 'unknown error'}`)
      // The load buttons are locked during a test, so "loading" means a worker crash and a fallback.
      if (d.status === 'loading') return broken('The detection stopped and had to load again')
      if (d.status !== 'running') return interrupted(`The detection stopped (${d.status})`)
      if (d.model !== startDetection.model || d.host !== startDetection.host || d.activeDelegate !== startDetection.activeDelegate)
        return broken('The model or the processor changed')
      if (now - lastResultAt > STALL_MS) return broken(`No detection result for ${STALL_MS / 1000} seconds`)
      const extra = getFault?.()
      return extra ? broken(extra) : null
    }

    function check(): void {
      if (finished) return
      const now = deps.now()
      const reason = stopReason(now)
      if (reason !== null) {
        finish(reason, collector ? Math.min(now, measureStart + durationMs) : now)
        return
      }
      if (collector && now >= measureStart + durationMs) {
        finish(null, measureStart + durationMs)
        return
      }
      collector?.advance(now)
      onProgress?.({
        phase: collector ? 'measuring' : 'warm-up',
        elapsedMs: collector ? now - measureStart : 0,
        durationMs,
        periods: collector ? [...collector.closed] : [],
      })
    }

    cleanups.push(
      detection.onSample((sample) => {
        if (sample.kind === 'result') lastResultAt = sample.atMs
        if (!collector) {
          if (sample.kind === 'result' && ++warmupResults >= WARMUP_RESULTS) {
            measureStart = sample.atMs
            collector = new PeriodCollector(measureStart, periodMs, getCounters)
          }
          return
        }
        if (sample.atMs >= measureStart + durationMs) return
        if (sample.kind === 'dropped') collector.addDropped(sample.atMs)
        else collector.addResult(sample.atMs, { inferenceMs: sample.inferenceMs, roundTripMs: sample.roundTripMs ?? null })
      }),
      detection.subscribe(() => {
        // Results also change the snapshot. Only a change of the status is urgent here.
        if (detection.getSnapshot().status !== 'running') check()
      }),
      camera.subscribe(check),
      deps.onHidden(check),
      deps.every(250, check),
    )
    signal?.addEventListener('abort', check)
    cleanups.push(() => signal?.removeEventListener('abort', check))
    check()
  })
}
