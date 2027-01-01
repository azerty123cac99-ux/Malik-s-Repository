import { exactError } from '../shared/errors'
import { watchExternalRequests } from '../shared/externalWatch'
import { createRunner, type Runner } from './mediapipeRunner'
import { closeFrame, HostFailure, type FromWorker, type ToWorker } from './protocol'

const scope = self as unknown as DedicatedWorkerGlobalScope
const send = (message: FromWorker) => scope.postMessage(message)

// MediaPipe looks up fetch at call time, so this also sees its logging request.
watchExternalRequests(scope, (event) => send({ type: 'external', event }))

let runner: Runner | null = null

async function load(message: Extract<ToWorker, { type: 'load' }>): Promise<void> {
  if (typeof OffscreenCanvas === 'undefined') throw new HostFailure('OffscreenCanvas is not available in the worker')
  // An explicit canvas also avoids the user agent check of MediaPipe.
  runner = await createRunner(message.model, message.delegate, () => new OffscreenCanvas(1, 1))
  send({ type: 'loaded', info: runner.info })
}

scope.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  try {
    if (data.type === 'load') await load(data)
    else if (data.type === 'detect') {
      try {
        if (!runner) throw new Error('No model is loaded in the worker')
        send({ type: 'result', result: runner.detect(data.frame, data.timestampMs) })
      } finally {
        closeFrame(data.frame)
      }
    } else {
      try {
        runner?.close()
      } finally {
        runner = null
        // close() sends the MediaPipe log. Wait, so that the CSP event can still be counted.
        setTimeout(() => send({ type: 'closed' }), 200)
      }
    }
  } catch (error) {
    send({ type: 'failed', error: exactError(error), hostBroken: error instanceof HostFailure })
  }
}

send({ type: 'started' })
