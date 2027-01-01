import type { Measurements, TestStatus } from '../shared/types'

export type MethodLetter = 'A' | 'B' | 'C' | 'D'
/** The methods under test. */
export const LETTERS: readonly MethodLetter[] = ['A', 'B', 'C']
/** D is the Apple Camera app. It is a reference, so it does not change the status of a scene. */
export const ALL_LETTERS: readonly MethodLetter[] = [...LETTERS, 'D']
export const CRITERIA = ['highlights', 'shadows', 'sharpness', 'noise', 'color'] as const
export const RATINGS = ['Good', 'Acceptable', 'Poor'] as const

export const stateKey = (l: MethodLetter) => `${l} state`
export const ratingKey = (l: MethodLetter, criterion: string) => `${l} ${criterion}`

/** Pass means "test complete", not "good quality". */
export function qualityStatus(measurements: Measurements, answers: Record<string, string>): TestStatus {
  const states = LETTERS.map((l) => measurements[stateKey(l)])
  if (states.includes('error')) return 'fail'
  if (states.every((s) => s === 'unsupported')) return 'unsupported'
  const complete = LETTERS.every((l) => {
    const state = measurements[stateKey(l)]
    if (state === 'unsupported') return true
    return state === 'ok' && CRITERIA.every((c) => (RATINGS as readonly string[]).includes(answers[ratingKey(l, c)] ?? ''))
  })
  return complete ? 'pass' : 'not-tested'
}
