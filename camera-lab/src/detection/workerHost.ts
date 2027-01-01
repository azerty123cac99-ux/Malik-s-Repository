import { addHosts, connections } from '../diagnostics/connections'
import { exactError } from '../shared/errors'
import type { ExternalWatchEvent } from '../shared/externalWatch'
import { CLOSE_TIMEOUT_MS, DETECT_TIMEOUT_MS, MODEL_LOAD_TIMEOUT_MS, WORKER_START_TIMEOUT_MS } from './config'
import { closeFrame, HostFailure, type FromWorker, type ModelHost, type ToWorker } from './protocol'
import { withVisibleTimeout } from '../shared/visibleTimeout'

function countExternal(event: ExternalWatchEvent): void {
  const now = connections.getSnapshot()
  if (event.kind === 'csp') connections.update({ workerCspEvents: now.workerCspEvents + 1 })
  else connections.update({ workerExternalAttempts: now.workerExternalAttempts + 1 })
  addHosts([event.host])
}

type ReplyOf<T extends FromWorker['type']> = Extract<FromWorker, { type: T }>
interface Waiting {
  type: FromWorker['type']
  resolve(message: FromWorker): void
  reject(error: Error): void
}

export type WorkerLike = Pick<Worker, 'postMessage' | 'terminate' | 'onmessage' | 'onerror' | 'onmessageerror'>

const newWorker = (): WorkerLike => new Worker(new URL('./detection.worker.ts', import.meta.url), { type: 'module' })

/** One worker for one model. Ending the worker is the only sure way to give back the WASM memory. */
export function createWorkerHost(create: () => WorkerLike = newWorker): ModelHost {
  let waiting: Waiting | null = null
  let broken: Error | null = null
  let worker: WorkerLike | null = null

  function stop(error: Error): void {
    broken ??= error
    worker?.terminate()
    waiting?.reject(broken)
    waiting = null
  }

  function expect<T extends FromWorker['type']>(type: T, timeoutMs: number, what: string): Promise<ReplyOf<T>> {
    if (broken) return Promise.reject(broken)
    const reply = new Promise<FromWorker>((resolve, reject) => {
      waiting = { type, resolve, reject }
    })
    return withVisibleTimeout(reply, timeoutMs, () => {
      const error = new HostFailure(`${what}: no answer from the worker after ${timeoutMs / 1000} s`)
      stop(error)
      return error
    }) as Promise<ReplyOf<T>>
  }

  function post(message: ToWorker, transfer: Transferable[] = []): void {
    if (broken || !worker) throw broken ?? new HostFailure('The worker did not start')
    worker.postMessage(message, transfer)
  }

  let started: Promise<unknown>
  try {
    worker = create()
    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if (data.type === 'external') return countExternal(data.event)
      const current = waiting
      if (!current) return
      if (data.type === 'failed') {
        waiting = null
        current.reject(data.hostBroken ? new HostFailure(data.error) : new Error(data.error))
      } else if (data.type === current.type) {
        waiting = null
        current.resolve(data)
      }
    }
    worker.onerror = (event) => {
      event.preventDefault()
      const text = event.message ? `${event.message} (line ${event.lineno})` : 'error event without a message'
      stop(new HostFailure(`The worker failed: ${text}`))
    }
    worker.onmessageerror = () => stop(new HostFailure('The worker sent a message that could not be read'))
    started = expect('started', WORKER_START_TIMEOUT_MS, 'Worker start')
  } catch (error) {
    broken = new HostFailure(`The worker could not be created. ${exactError(error)}`)
    started = Promise.reject(broken)
  }
  // load() reports this error. Without a handler the browser would report it a second time.
  started.catch(() => {})

  return {
    kind: 'worker',
    async load(model, delegate) {
      await started
      post({ type: 'load', model, delegate })
      return (await expect('loaded', MODEL_LOAD_TIMEOUT_MS, 'Model load')).info
    },
    async detect(frame, timestampMs) {
      try {
        post({ type: 'detect', frame, timestampMs }, 'close' in frame ? [frame] : [])
      } catch (error) {
        closeFrame(frame)
        throw error
      }
      return (await expect('result', DETECT_TIMEOUT_MS, 'Detection')).result
    },
    async close() {
      // A detection that still runs ends first in the worker. Nobody waits for it any more.
      waiting?.reject(new Error('The model was closed'))
      waiting = null
      try {
        post({ type: 'close' })
        await expect('closed', CLOSE_TIMEOUT_MS, 'Close')
      } catch {
        // The worker ends in any case.
      }
      stop(new HostFailure('The worker was closed'))
    },
    abort: () => stop(new HostFailure('The load was cancelled')),
  }
}
