import { round } from '../diagnostics/stats'
import { beginBusy, recordTest } from '../diagnostics/store'
import { exactError } from '../shared/errors'
import { WARMUP_RESULTS } from './config'
import { detectionService } from './detectionService'
import { periodRows, slowdownPercent } from './periods'
import { setupMeasurements } from './recordResults'
import { runTimedTest } from './runTimedTest'
import { timedTestStatus, type TimedProgress, type TimedTestResult } from './timedTest'

/** Detection-only test. Detection must already run. An invalid test is never a pass. */
export async function recordTimedTest(
  id: 'detect-30s' | 'detect-5min',
  durationMs: number,
  signal: AbortSignal,
  onProgress: (progress: TimedProgress) => void,
): Promise<void> {
  const release = beginBusy(id)
  const setup = setupMeasurements(detectionService.getSnapshot())
  try {
    let result: TimedTestResult
    try {
      result = await runTimedTest({ durationMs, signal, onProgress })
    } catch (error) {
      result = { valid: false, invalidReason: exactError(error), fault: true, periods: [], total: null, warmupResults: 0, wakeLock: '' }
    }
    const { valid, invalidReason, periods, total } = result
    recordTest(id, {
      status: timedTestStatus(result),
      errors: invalidReason === null ? [] : [result.fault ? invalidReason : `Invalid test: ${invalidReason}`],
      measurements: {
        ...setup,
        // The frame size is known only after the first result.
        frameSize: setupMeasurements(detectionService.getSnapshot()).frameSize ?? null,
        valid,
        invalidReason,
        plannedSeconds: durationMs / 1000,
        measuredSeconds: total?.seconds ?? 0,
        notMeasured: `Model load and the first ${WARMUP_RESULTS} results`,
        results: total?.results ?? 0,
        perSecond: total?.perSecond ?? null,
        medianMs: total?.medianMs ?? null,
        p95Ms: total?.p95Ms ?? null,
        roundTripMedianMs: total?.roundTripMedianMs ?? null,
        droppedFrames: total?.dropped ?? 0,
        slowdownLastPeriodPercent: round(slowdownPercent(periods)),
        wakeLock: result.wakeLock,
        periods: periodRows(periods),
      },
    })
  } finally {
    release()
  }
}
