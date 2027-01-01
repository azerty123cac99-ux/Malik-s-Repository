import type { CameraSnapshot } from '../shared/types'

export interface CycleResult {
  cycle: number
  ok: boolean
  startMs: number | null
  error: string | null
}

export interface CycleOptions {
  count: number
  timeoutMs: number
  start(): Promise<CameraSnapshot>
  stop(): Promise<void>
  pause(): Promise<void>
  cancelled(): boolean
  onResult(result: CycleResult): void
}

/** Runs start and stop in turn. A start that hangs counts as a failure and the next cycle continues. */
export async function runCycles(o: CycleOptions): Promise<CycleResult[]> {
  const results: CycleResult[] = []
  for (let cycle = 1; cycle <= o.count && !o.cancelled(); cycle += 1) {
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), o.timeoutMs)
    })
    const snapshot = await Promise.race([o.start(), timeout])
    clearTimeout(timer)
    await o.stop()
    if (o.cancelled()) break
    const ok = snapshot?.status === 'live'
    const result: CycleResult = {
      cycle,
      ok,
      startMs: ok ? snapshot.startMs : null,
      error: ok ? null : snapshot ? (snapshot.error?.exact ?? `Camera state: ${snapshot.status}`) : `No result in ${o.timeoutMs / 1000} seconds`,
    }
    results.push(result)
    o.onResult(result)
    await o.pause()
  }
  return results
}
