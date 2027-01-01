import { exactError } from '../shared/errors'

export interface WakeLockHolder {
  /** Plain text for the report. */
  describe(): string
  release(): void
}

/** Keeps the screen on if the browser can. Asks again if the system takes the lock away. */
export function holdWakeLock(): WakeLockHolder {
  const api = (navigator as Navigator & { wakeLock?: WakeLock }).wakeLock
  if (!api) return { describe: () => 'Unsupported', release: () => {} }
  let done = false
  let lost = 0
  let lock: WakeLockSentinel | null = null
  let text = 'No answer from the browser'

  const ask = async () => {
    try {
      const got = await api.request('screen')
      if (done) {
        await got.release()
        return
      }
      lock = got
      text = 'Active'
      got.addEventListener('release', () => {
        if (done) return
        lost++
        text = 'Released by the system'
        // Only three tries: in low power mode each new lock can go away again.
        if (lost <= 3 && document.visibilityState === 'visible') void ask()
      })
    } catch (error) {
      text = `Error: ${exactError(error)}`
    }
  }
  void ask()
  return {
    describe: () => (lost > 0 ? `${text}, released by the system ${lost} times` : text),
    release() {
      done = true
      lock?.release().catch(() => {})
    },
  }
}
