import { expect, it } from 'vitest'
import { answersStatus } from './answersStatus'

it('needs Yes for every question', () => {
  const q = ['a', 'b']
  expect(answersStatus({}, q)).toBe('not-tested')
  expect(answersStatus({ a: 'Yes', b: 'Not checked' }, q)).toBe('not-tested')
  expect(answersStatus({ a: 'Yes', b: 'Yes' }, q)).toBe('pass')
  expect(answersStatus({ a: 'No' }, q)).toBe('fail')
})
