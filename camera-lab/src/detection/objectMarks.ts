import type { Measurements, MeasurementRow } from '../shared/types'

export type Mark = 'Correct' | 'Wrong'
export interface MarkedItem {
  label: string
  confidence: number
  mark: Mark
}

const count = (value: unknown) => (typeof value === 'number' ? value : 0)

/** Adds one marked result to the saved ones. Only label, confidence and mark are kept. */
export function addMarks(old: Measurements, items: readonly MarkedItem[], missed: number): Measurements {
  const before: MeasurementRow[] = Array.isArray(old.marks) ? old.marks : []
  return {
    markedResults: count(old.markedResults) + 1,
    markedCorrect: count(old.markedCorrect) + items.filter((i) => i.mark === 'Correct').length,
    markedWrong: count(old.markedWrong) + items.filter((i) => i.mark === 'Wrong').length,
    markedMissed: count(old.markedMissed) + missed,
    // The counts stay complete. The list keeps the newest 100 items.
    marks: [...before, ...items.map(({ label, confidence, mark }) => ({ label, confidence, mark }))].slice(-100),
  }
}
export const NO_MARKS: Measurements = { markedResults: 0, markedCorrect: 0, markedWrong: 0, markedMissed: 0, marks: [] }
