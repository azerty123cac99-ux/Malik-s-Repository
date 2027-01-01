import { expect, it } from 'vitest'
import { CRITERIA, qualityStatus, ratingKey, type MethodLetter } from './quality'

const rate = (...letters: MethodLetter[]) => Object.fromEntries(letters.flatMap((l) => CRITERIA.map((c) => [ratingKey(l, c), 'Poor'])))

it('is complete when each available method is captured and rated, even if the rating is Poor', () => {
  const states = { 'A state': 'ok', 'B state': 'ok', 'C state': 'ok' }
  expect(qualityStatus(states, rate('A', 'B', 'C'))).toBe('pass')
  expect(qualityStatus(states, rate('A', 'B'))).toBe('not-tested')
  expect(qualityStatus(states, { ...rate('A', 'B', 'C'), 'B noise': 'Not rated' })).toBe('not-tested')
  expect(qualityStatus({ ...states, 'A state': 'unsupported' }, rate('B', 'C'))).toBe('pass')
  expect(qualityStatus({ ...states, 'A state': 'error' }, rate('B', 'C'))).toBe('fail')
  expect(qualityStatus({}, {})).toBe('not-tested')
  // The Apple Camera reference cannot make a scene pass or fail.
  expect(qualityStatus({ 'D state': 'ok' }, rate('D'))).toBe('not-tested')
  expect(qualityStatus({ ...states, 'D state': 'error' }, rate('A', 'B', 'C'))).toBe('pass')
})
