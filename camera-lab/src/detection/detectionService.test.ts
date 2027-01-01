import { describe, expect, it, vi } from 'vitest'
import type { DetectionDelegate, DetectionHost } from '../shared/types'
import { LocalDetectionService, type DetectionDeps, type TimedSample } from './detectionService'
import { HostFailure, type FrameImage, type ModelHost } from './protocol'
import { createWorkerHost, type WorkerLike } from './workerHost'

const video = {} as HTMLVideoElement
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

interface Plan {
  load?: (host: DetectionHost, delegate: DetectionDelegate) => Promise<void> | void
  detect?: (host: DetectionHost) => Promise<void> | void
}

function setup(plan: Plan = {}) {
  const log: string[] = []
  const frames: Array<{ close: ReturnType<typeof vi.fn> }> = []
  let onFrame: ((presented: number | null) => void) | null = null
  const deps: DetectionDeps = {
    createHost: async (kind) => {
      const host: ModelHost = {
        kind,
        async load(model, delegate) {
          log.push(`load ${kind} ${model} ${delegate}`)
          await plan.load?.(kind, delegate)
          return { modelLoadMs: 5, notes: [] }
        },
        async detect(frame, timestampMs) {
          try {
            await plan.detect?.(kind)
            return { model: 'object', objects: [], frameWidth: 1, frameHeight: 1, timestampMs, inferenceMs: 7 }
          } finally {
            ;(frame as ImageBitmap).close()
          }
        },
        async close() {
          log.push(`close ${kind}`)
        },
        abort: () => void log.push(`abort ${kind}`),
      }
      return host
    },
    watchFrames(_video, callback) {
      onFrame = callback
      return () => {
        onFrame = null
      }
    },
    createGrabber: () => ({
      async grab() {
        const frame = { close: vi.fn() }
        frames.push(frame)
        return frame as unknown as FrameImage
      },
    }),
  }
  const service = new LocalDetectionService(deps)
  const samples: TimedSample[] = []
  service.onSample((s) => samples.push(s))
  return { service, log, frames, samples, frame: () => onFrame?.(null), looping: () => onFrame !== null }
}

describe('load', () => {
  it('falls back from GPU to CPU and keeps the exact error', async () => {
    const t = setup({
      load: (_h, d) => {
        if (d === 'GPU') throw new Error('no GPU')
      },
    })
    const s = await t.service.load('object', 'GPU')
    expect(s).toMatchObject({ status: 'ready', host: 'worker', requestedDelegate: 'GPU', activeDelegate: 'CPU' })
    expect(s.notes).toEqual(['Worker, GPU: failed. Error: no GPU'])
  })

  it('goes to the main thread if the worker is broken, and reports a total failure', async () => {
    const broken = setup({
      load: (h) => {
        if (h === 'worker') throw new HostFailure('dead')
      },
    })
    expect(await broken.service.load('object', 'GPU')).toMatchObject({ status: 'ready', host: 'main-thread', activeDelegate: 'GPU' })
    expect(broken.log).toEqual(['load worker object GPU', 'close worker', 'load main-thread object GPU'])

    const all = setup({
      load: () => {
        throw new Error('bad model')
      },
    })
    expect(await all.service.load('object', 'GPU')).toMatchObject({ status: 'error', error: 'Error: bad model', host: null, activeDelegate: null })
  })

  it('closes the old model first, and the latest of two calls wins', async () => {
    const t = setup()
    await t.service.load('object', 'CPU')
    const [a, b] = await Promise.all([t.service.load('face', 'CPU'), t.service.load('pose', 'CPU')])
    expect(a.model).toBe('pose')
    expect(b).toMatchObject({ model: 'pose', status: 'ready' })
    expect(t.log).toEqual(['load worker object CPU', 'close worker', 'load worker pose CPU'])
  })

  it('closes a model that finishes after close()', async () => {
    let finish = () => {}
    const t = setup({ load: () => new Promise<void>((r) => (finish = r)) })
    const loading = t.service.load('object', 'CPU')
    await flush()
    const closing = t.service.close()
    finish()
    await closing
    expect((await loading).status).toBe('idle')
    expect(t.log).toEqual(['load worker object CPU', 'abort worker', 'close worker'])
  })
})

describe('run', () => {
  it('has one frame in work, drops the others and closes every frame', async () => {
    let finish = () => {}
    const t = setup({ detect: () => new Promise<void>((r) => (finish = r)) })
    await t.service.load('object', 'CPU')
    t.service.run(video)
    t.frame()
    await flush()
    t.frame()
    t.frame()
    expect(t.samples.map((s) => s.kind)).toEqual(['dropped', 'dropped'])
    finish()
    await flush()
    expect(t.samples.at(-1)).toMatchObject({ kind: 'result', inferenceMs: 7 })
    expect(t.frames).toHaveLength(1)
    expect(t.frames[0]!.close).toHaveBeenCalledTimes(1)
  })

  it('closes a frame that is ready after pause, and ignores it', async () => {
    const t = setup()
    await t.service.load('object', 'CPU')
    t.service.run(video)
    t.frame()
    t.service.pause()
    await flush()
    expect(t.frames[0]!.close).toHaveBeenCalledTimes(1)
    expect(t.samples).toEqual([])
    expect(t.service.getSnapshot().status).toBe('ready')
  })

  it('stops with the exact error if the model fails', async () => {
    const t = setup({
      detect: () => {
        throw new Error('bad frame')
      },
    })
    await t.service.load('object', 'CPU')
    t.service.run(video)
    t.frame()
    await flush()
    expect(t.service.getSnapshot()).toMatchObject({ status: 'error', error: 'Error: bad frame' })
    expect(t.looping()).toBe(false)
    expect(t.frames[0]!.close).toHaveBeenCalled()
  })

  it('moves to the main thread after a worker crash and continues', async () => {
    const t = setup({
      detect: (h) => {
        if (h === 'worker') throw new HostFailure('crash')
      },
    })
    await t.service.load('object', 'GPU')
    t.service.run(video)
    t.frame()
    await flush()
    await flush()
    expect(t.service.getSnapshot()).toMatchObject({ status: 'running', host: 'main-thread' })
    expect(t.service.getSnapshot().notes[0]).toContain('HostFailure: crash')
  })
})

describe('worker host', () => {
  function fakeWorker() {
    const worker: WorkerLike = { postMessage: vi.fn(), terminate: vi.fn(), onmessage: null, onerror: null, onmessageerror: null }
    const answer = (data: unknown) => worker.onmessage?.call(worker as Worker, { data } as MessageEvent)
    return { worker, answer }
  }

  it('reports a worker that cannot be created', async () => {
    const host = createWorkerHost(() => {
      throw new Error('blocked')
    })
    await expect(host.load('object', 'CPU')).rejects.toThrow('The worker could not be created. Error: blocked')
  })

  it('ends the worker if it does not answer', async () => {
    vi.useFakeTimers()
    const { worker } = fakeWorker()
    const loading = createWorkerHost(() => worker).load('object', 'CPU')
    const check = expect(loading).rejects.toThrow('Worker start: no answer from the worker after 15 s')
    await vi.advanceTimersByTimeAsync(15_000)
    await check
    expect(worker.terminate).toHaveBeenCalled()
    vi.useRealTimers()
  })

  it('separates a model error from a broken worker, and rejects on a crash', async () => {
    const { worker, answer } = fakeWorker()
    const host = createWorkerHost(() => worker)
    answer({ type: 'started' })
    const loading = host.load('object', 'CPU')
    await flush()
    answer({ type: 'failed', error: 'bad model', hostBroken: false })
    await expect(loading).rejects.not.toBeInstanceOf(HostFailure)

    const frame = { close: vi.fn() } as unknown as ImageBitmap
    const detecting = host.detect(frame, 1)
    worker.onerror?.call(worker as Worker, { preventDefault() {}, message: 'boom', lineno: 3 } as ErrorEvent)
    await expect(detecting).rejects.toThrow('The worker failed: boom (line 3)')
    await expect(host.detect(frame, 2)).rejects.toThrow('boom')
    expect(frame.close).toHaveBeenCalledTimes(1)
  })
})
