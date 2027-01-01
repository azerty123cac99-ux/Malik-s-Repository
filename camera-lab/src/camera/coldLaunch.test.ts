import { expect, it } from 'vitest'
import { parseColdLaunches, summariseColdLaunches } from './coldLaunch'

it('accepts only well-formed saved counters', () => {
  expect(parseColdLaunches({ safari: 'oof', standalone: 'xyz' })).toEqual({ safari: 'oof', standalone: '' })
  expect(parseColdLaunches(null)).toEqual({ safari: '', standalone: '' })
  expect(parseColdLaunches([1])).toEqual({ safari: '', standalone: '' })
})

it('passes only after 10 launches without a failure', () => {
  expect(summariseColdLaunches('')).toEqual({ opened: 0, failed: 0, status: 'not-tested' })
  expect(summariseColdLaunches('o'.repeat(9)).status).toBe('not-tested')
  expect(summariseColdLaunches('o'.repeat(10)).status).toBe('pass')
  expect(summariseColdLaunches('oof')).toEqual({ opened: 2, failed: 1, status: 'fail' })
})
