import { createRunner, type GlCanvas, type Runner } from './mediapipeRunner'
import { closeFrame, type ModelHost } from './protocol'

/** Loaded only when the worker does not work. */
export function createMainThreadHost(): ModelHost {
  let runner: Runner | null = null
  return {
    kind: 'main-thread',
    async load(model, delegate) {
      runner = await createRunner(model, delegate, () => document.createElement('canvas') as unknown as GlCanvas)
      return runner.info
    },
    async detect(frame, timestampMs) {
      try {
        if (!runner) throw new Error('No model is loaded')
        return runner.detect(frame, timestampMs)
      } finally {
        closeFrame(frame)
      }
    },
    async close() {
      try {
        runner?.close()
      } catch (error) {
        console.warn('Closing the model failed', error)
      }
      runner = null
    },
    // A load on the page cannot be stopped. The service closes it when it ends.
    abort: () => {},
  }
}
