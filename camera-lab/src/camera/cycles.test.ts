import { expect, it } from 'vitest'
import type { CameraSnapshot } from '../shared/types'
import { runCycles } from './cycles'

const live: CameraSnapshot = { status: 'live', request: null, error: null, startMs: 50, needsRestart: false }
const base = { count: 3, timeoutMs: 20, stop: async () => {}, pause: async () => {}, cancelled: () => false, onResult: () => {} }

it('counts a start that hangs as a failure and continues', async () => {
  let n = 0
  const results = await runCycles({ ...base, start: () => (++n === 2 ? new Promise(() => {}) : Promise.resolve(live)) })
  expect(results.map((r) => r.ok)).toEqual([true, false, true])
  expect(results[1]!.error).toContain('No result')
})

it('ends when it is cancelled', async () => {
  let done = 0
  const results = await runCycles({ ...base, start: async () => live, onResult: () => (done += 1), cancelled: () => done >= 1 })
  expect(results).toHaveLength(1)
})
