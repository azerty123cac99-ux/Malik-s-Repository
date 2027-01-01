/**
 * Rejects when the promise needs too long, but counts only the time in which the page is visible.
 * iOS freezes a page in the background, and that is not a fault of the worker.
 */
export function withVisibleTimeout<T>(promise: Promise<T>, ms: number, createError: () => Error): Promise<T> {
  return new Promise((resolve, reject) => {
    const step = Math.min(500, ms)
    let passed = 0
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      passed += step
      if (passed < ms) return
      clearInterval(timer)
      reject(createError())
    }, step)
    promise.then(
      (value) => {
        clearInterval(timer)
        resolve(value)
      },
      (error: unknown) => {
        clearInterval(timer)
        reject(error)
      },
    )
  })
}
