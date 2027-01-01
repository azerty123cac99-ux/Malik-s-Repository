import { exactError } from '../shared/errors'
import { Observable } from '../shared/observable'
import type {
  DetectionDelegate,
  DetectionHost,
  DetectionModelId,
  DetectionSample,
  DetectionService,
  DetectionSnapshot,
} from '../shared/types'
import { FrameGate } from './frameLogic'
import { FrameGrabber, watchFrames } from './frameSource'
import { attemptsAfter, HOST_TEXT, loadPlan } from './loadPlan'
import { closeFrame, HostFailure, type FrameImage, type ModelHost } from './protocol'
import { createWorkerHost } from './workerHost'

/** roundTripMs: from the start of the frame copy until the result is back on the page. */
export type TimedSample = DetectionSample & { roundTripMs?: number }

export interface DetectionDeps {
  createHost(kind: DetectionHost): Promise<ModelHost>
  watchFrames(video: HTMLVideoElement, onFrame: (presentedFrames: number | null) => void): () => void
  createGrabber(onNote: (note: string) => void): { grab(video: HTMLVideoElement): Promise<FrameImage | null> }
}

const browserDeps: DetectionDeps = {
  createHost: async (kind) => (kind === 'worker' ? createWorkerHost() : (await import('./mainThreadHost')).createMainThreadHost()),
  watchFrames,
  createGrabber: (onNote) => new FrameGrabber(onNote),
}

interface Session {
  host: ModelHost
  gate: FrameGate
  grabber: ReturnType<DetectionDeps['createGrabber']>
}

const IDLE: DetectionSnapshot = {
  status: 'idle',
  model: null,
  host: null,
  requestedDelegate: 'GPU',
  activeDelegate: null,
  modelLoadMs: null,
  notes: [],
  error: null,
  lastResult: null,
}

export class LocalDetectionService implements DetectionService {
  private readonly state = new Observable<DetectionSnapshot>(IDLE)
  private readonly sampleListeners = new Set<(sample: TimedSample) => void>()
  private readonly deps: DetectionDeps
  /** Each load or close gets a new number. Older work stops when the number changed. */
  private ticket = 0
  /** Changes at each run and pause, so that a late result of an old run is ignored. */
  private runNumber = 0
  private queue: Promise<void> = Promise.resolve()
  private session: Session | null = null
  private loadingHost: ModelHost | null = null
  private stopFrames: (() => void) | null = null

  constructor(deps: DetectionDeps = browserDeps) {
    this.deps = deps
  }

  getSnapshot = (): DetectionSnapshot => this.state.getSnapshot()
  subscribe = (listener: () => void): (() => void) => this.state.subscribe(listener)

  onSample(listener: (sample: TimedSample) => void): () => void {
    this.sampleListeners.add(listener)
    return () => {
      this.sampleListeners.delete(listener)
    }
  }

  load(model: DetectionModelId, delegate: DetectionDelegate): Promise<DetectionSnapshot> {
    return this.startLoad(model, delegate)
  }

  run(video: HTMLVideoElement): void {
    const session = this.session
    if (!session || this.getSnapshot().status !== 'ready') return
    session.gate.restart()
    const run = ++this.runNumber
    this.stopFrames = this.deps.watchFrames(video, (presented) => {
      if (run === this.runNumber) this.onFrame(session, video, presented, run)
    })
    this.state.update({ status: 'running' })
  }

  pause(): void {
    this.stopLoop()
    if (this.getSnapshot().status === 'running') this.state.update({ status: 'ready' })
  }

  async close(): Promise<void> {
    const ticket = this.begin()
    this.enqueue(async () => {
      await this.closeSession()
      if (ticket === this.ticket) this.state.set({ ...IDLE, requestedDelegate: this.getSnapshot().requestedDelegate })
    })
    await this.settled()
  }

  private begin(): number {
    this.stopLoop()
    this.loadingHost?.abort()
    return ++this.ticket
  }

  private enqueue(work: () => Promise<void>): void {
    this.queue = this.queue.then(work).catch((error: unknown) => {
      this.state.update({ status: 'error', error: exactError(error) })
    })
  }

  /** Waits for the newest load or close, so that an older caller also gets the final state. */
  private async settled(): Promise<DetectionSnapshot> {
    let seen: Promise<void>
    do {
      seen = this.queue
      await seen
    } while (seen !== this.queue)
    return this.getSnapshot()
  }

  private startLoad(model: DetectionModelId, requestedDelegate: DetectionDelegate, hosts?: DetectionHost[], notes: string[] = []) {
    const ticket = this.begin()
    this.state.set({ ...IDLE, status: 'loading', model, requestedDelegate, notes })
    this.enqueue(() => this.doLoad(ticket, model, requestedDelegate, notes, hosts))
    return this.settled()
  }

  private async doLoad(ticket: number, model: DetectionModelId, requested: DetectionDelegate, firstNotes: string[], hosts?: DetectionHost[]) {
    await this.closeSession()
    const notes = [...firstNotes]
    let plan = loadPlan(requested, hosts)
    let lastError = 'No way to load the model'
    while (ticket === this.ticket) {
      const [attempt, ...rest] = plan
      if (!attempt) break
      let host: ModelHost | null = null
      try {
        host = await this.deps.createHost(attempt.host)
        this.loadingHost = host
        if (ticket !== this.ticket) host.abort()
        const info = await host.load(model, attempt.delegate)
        if (ticket !== this.ticket) {
          await host.close()
          return
        }
        this.session = { host, gate: new FrameGate(), grabber: this.deps.createGrabber((note) => this.addNote(ticket, note)) }
        this.state.update({
          status: 'ready',
          host: attempt.host,
          activeDelegate: attempt.delegate,
          modelLoadMs: info.modelLoadMs,
          notes: [...notes, ...info.notes],
        })
        return
      } catch (error) {
        await host?.close()
        if (ticket !== this.ticket) return
        lastError = exactError(error)
        notes.push(`${HOST_TEXT[attempt.host]}, ${attempt.delegate}: failed. ${lastError}`)
        this.state.update({ notes: [...notes] })
        plan = attemptsAfter(rest, attempt, error instanceof HostFailure)
      } finally {
        this.loadingHost = null
      }
    }
    if (ticket === this.ticket) this.state.update({ status: 'error', error: lastError })
  }

  private addNote(ticket: number, note: string): void {
    if (ticket === this.ticket) this.state.update({ notes: [...this.getSnapshot().notes, note] })
  }

  private async closeSession(): Promise<void> {
    const old = this.session
    this.session = null
    await old?.host.close()
  }

  private stopLoop(): void {
    this.runNumber++
    this.stopFrames?.()
    this.stopFrames = null
  }

  private emit(sample: TimedSample): void {
    for (const listener of this.sampleListeners) listener(sample)
  }

  private onFrame(session: Session, video: HTMLVideoElement, presented: number | null, run: number): void {
    const { send, dropped } = session.gate.offer(presented)
    const atMs = performance.now()
    for (let i = 0; i < dropped; i++) this.emit({ kind: 'dropped', atMs })
    if (send) void this.detect(session, video, run, atMs)
  }

  private async detect(session: Session, video: HTMLVideoElement, run: number, startedAt: number): Promise<void> {
    try {
      const frame = await session.grabber.grab(video)
      if (!frame) return
      if (run !== this.runNumber) {
        closeFrame(frame)
        return
      }
      const result = await session.host.detect(frame, startedAt)
      if (run !== this.runNumber) return
      const atMs = performance.now()
      this.state.update({ lastResult: result })
      this.emit({ kind: 'result', atMs, inferenceMs: result.inferenceMs, roundTripMs: atMs - startedAt })
    } catch (error) {
      // The model was closed or replaced, so this error has no meaning.
      if (this.session !== session) return
      if (error instanceof HostFailure && session.host.kind === 'worker') void this.moveToMainThread(error, run === this.runNumber ? video : null)
      else {
        this.stopLoop()
        this.state.update({ status: 'error', error: exactError(error) })
      }
    } finally {
      session.gate.done()
    }
  }

  private async moveToMainThread(error: HostFailure, video: HTMLVideoElement | null): Promise<void> {
    const { model, requestedDelegate, notes } = this.getSnapshot()
    if (!model) return
    const loading = this.startLoad(model, requestedDelegate, ['main-thread'], [...notes, `The worker stopped during detection. ${exactError(error)}`])
    const ticket = this.ticket
    await loading
    if (video && ticket === this.ticket) this.run(video)
  }
}

export const detectionService = new LocalDetectionService()
