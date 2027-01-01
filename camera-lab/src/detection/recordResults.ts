import { median, percentile, round } from '../diagnostics/stats'
import { recordTest } from '../diagnostics/store'
import type { TestId } from '../diagnostics/tests'
import type { DetectionFrameResult, DetectionModelId, DetectionSnapshot, Measurements } from '../shared/types'
import { detectionService } from './detectionService'
import { HOST_TEXT } from './loadPlan'

export const MODEL_TEST: Record<DetectionModelId, TestId> = { face: 'detect-face', pose: 'detect-pose', object: 'detect-object' }
const SAVE_EVERY_MS = 10_000
const MAX_SAMPLES = 600

export function itemCount(result: DetectionFrameResult): number {
  if (result.model === 'face') return result.faces.length
  if (result.model === 'pose') return result.poses.length
  return result.objects.length
}

/** Setup values that are the same for all detection tests. */
export function setupMeasurements(s: DetectionSnapshot): Measurements {
  return {
    model: s.model,
    runsIn: s.host && HOST_TEXT[s.host],
    requestedProcessor: s.requestedDelegate,
    activeProcessor: s.activeDelegate,
    modelLoadMs: round(s.modelLoadMs, 0),
    frameSize: s.lastResult && `${s.lastResult.frameWidth} x ${s.lastResult.frameHeight}`,
    notes: s.notes.join(' | ').slice(0, 590),
  }
}

/**
 * Saves a pass only after a real result with at least one detected item.
 * Saves a fail if the model cannot load or stops. No item found changes nothing.
 */
export function watchDetectionResults(models: readonly DetectionModelId[]): () => void {
  let newLoad = true
  let lastError: string | null = null
  let inference: number[] = []
  let roundTrip: number[] = []
  let results = 0
  let dropped = 0
  let maxItems = 0
  let lastSave = Number.NEGATIVE_INFINITY

  function save(s: DetectionSnapshot): void {
    if (!s.model || maxItems === 0) return
    lastSave = performance.now()
    recordTest(MODEL_TEST[s.model], {
      status: 'pass',
      errors: [],
      measurements: {
        ...setupMeasurements(s),
        detectedItemsMax: maxItems,
        results,
        medianMs: round(median(inference)),
        p95Ms: round(percentile(inference, 95)),
        roundTripMedianMs: round(median(roundTrip)),
        droppedFrames: dropped,
      },
    })
  }

  const offSample = detectionService.onSample((sample) => {
    const s = detectionService.getSnapshot()
    if (!s.model || !models.includes(s.model)) return
    if (sample.kind === 'dropped') {
      dropped++
      return
    }
    results++
    inference = [...inference.slice(1 - MAX_SAMPLES), sample.inferenceMs]
    if (sample.roundTripMs !== undefined) roundTrip = [...roundTrip.slice(1 - MAX_SAMPLES), sample.roundTripMs]
    const first = maxItems === 0
    if (s.lastResult) maxItems = Math.max(maxItems, itemCount(s.lastResult))
    if ((first && maxItems > 0) || performance.now() - lastSave > SAVE_EVERY_MS) save(s)
  })

  let lastRunning: DetectionSnapshot | null = null
  const offState = detectionService.subscribe(() => {
    const s = detectionService.getSnapshot()
    // The end of a run, also by close: save the final numbers.
    if (s.status !== 'running' && lastRunning) {
      if (s.status !== 'error') save(lastRunning)
      lastRunning = null
    }
    if (!s.model || !models.includes(s.model)) return
    if (s.status === 'running') lastRunning = s
    if (s.status === 'loading') {
      newLoad = true
      lastError = null
    }
    if (s.status === 'ready' && newLoad) {
      newLoad = false
      inference = []
      roundTrip = []
      results = dropped = maxItems = 0
      lastSave = Number.NEGATIVE_INFINITY
    }
    if (s.status === 'error' && s.error !== null && s.error !== lastError) {
      lastError = s.error
      recordTest(MODEL_TEST[s.model], {
        status: /(WebAssembly|WebGL2) is not available/.test(s.error) ? 'unsupported' : 'fail',
        errors: [s.error, ...s.notes.filter((n) => n.includes('failed'))],
        measurements: setupMeasurements(s),
      })
    }
  })
  return () => {
    offSample()
    offState()
  }
}
