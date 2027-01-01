import type { DisplayContext, TestStatus } from '../shared/types'

/** One letter for each launch: o = opened, f = failed. The order makes undo possible. */
export type ColdLaunches = Record<DisplayContext, string>

/** A pass needs this many launches without a failure. */
export const COLD_LAUNCH_TARGET = 10

export function parseColdLaunches(raw: unknown): ColdLaunches {
  const source = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const clean = (value: unknown) => (typeof value === 'string' && /^[of]{0,500}$/.test(value) ? value : '')
  return { safari: clean(source.safari), standalone: clean(source.standalone) }
}

export function summariseColdLaunches(launches: string): { opened: number; failed: number; status: TestStatus } {
  const failed = launches.split('f').length - 1
  const opened = launches.length - failed
  return { opened, failed, status: failed > 0 ? 'fail' : opened >= COLD_LAUNCH_TARGET ? 'pass' : 'not-tested' }
}
