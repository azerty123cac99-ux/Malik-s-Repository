import type { Measurements, TestStatus } from '../shared/types'
import type { ServedFrom } from './offlineService'

/** What the app saw after the owner opened it again. */
export type FactId = 'camera' | 'object' | 'capture' | 'face' | 'pose'
export type OwnerCheckId = 'closed' | 'airplane'

export interface Fact {
  at: string
  /** navigator.onLine at that time. */
  onLine: boolean
  error: string | null
}

export interface Launch {
  at: string
  onLine: boolean
  servedFrom: ServedFrom
}

export interface GuideState {
  startedAt: string
  launch: Launch | null
  facts: Partial<Record<FactId, Fact>>
  checks: Record<OwnerCheckId, boolean>
  /** The owner gave the final answer. Later events change nothing. */
  finished: boolean
}

export const FACT_TEXT: Record<FactId, string> = {
  camera: 'Rear camera started',
  object: 'Object model loaded',
  capture: 'Photo captured in the app',
  face: 'Face model loaded (optional)',
  pose: 'Pose model loaded (optional)',
}
export const CHECK_TEXT: Record<OwnerCheckId, string> = {
  closed: 'I closed the app fully',
  airplane: 'Airplane mode is on and Wi-Fi is off',
}
const REQUIRED_FACTS = ['camera', 'object', 'capture'] as const
const FACT_IDS = Object.keys(FACT_TEXT) as FactId[]

export function startGuide(now: string): GuideState {
  return { startedAt: now, launch: null, facts: {}, checks: { closed: false, airplane: false }, finished: false }
}

/** A launch counts only if the page loaded after the start of the guide. */
export function withLaunch(state: GuideState, launch: Launch): GuideState {
  if (state.finished || launch.at <= state.startedAt) return state
  // Keep the results of an offline launch if iOS reloads the app later. Replace a launch that was online.
  if (state.launch && !state.launch.onLine) return state
  return { ...state, launch, facts: {} }
}

export function withFact(state: GuideState, id: FactId, fact: Fact): GuideState {
  if (state.finished || !state.launch) return state
  const old = state.facts[id]
  // A good offline result stays. An error or an online result can be replaced by a new try.
  if (old && !old.onLine && !old.error) return state
  if (old && old.error === fact.error && old.onLine === fact.onLine) return state
  return { ...state, facts: { ...state.facts, [id]: fact } }
}

export interface GuideResult {
  status: TestStatus
  /** Steps that are still open. */
  open: string[]
  /** Measured facts that disagree with an offline test. */
  contradictions: string[]
}

/** Pass needs the answer of the owner, all required facts, and no measured contradiction. */
export function evaluateGuide(state: GuideState, ownerSaysItWorked: boolean): GuideResult {
  const open: string[] = []
  const contradictions: string[] = []
  const { launch } = state
  for (const id of ['closed', 'airplane'] as const) if (!state.checks[id]) open.push(CHECK_TEXT[id])
  if (!launch) open.push('Close the app and open it again')
  else {
    if (launch.onLine) contradictions.push('The browser said "online" when the app opened')
    if (launch.servedFrom === 'network') contradictions.push('The page came from the network, not from the offline files')
  }
  for (const id of REQUIRED_FACTS) {
    const fact = state.facts[id]
    if (!fact) open.push(FACT_TEXT[id])
    else if (fact.error) contradictions.push(`${FACT_TEXT[id]}: no. ${fact.error}`)
    else if (fact.onLine) contradictions.push(`The browser said "online" at this step: ${FACT_TEXT[id]}`)
  }
  if (!ownerSaysItWorked) return { status: 'fail', open, contradictions }
  return { status: open.length + contradictions.length === 0 ? 'pass' : 'not-tested', open, contradictions }
}

export function factSummary(fact: Fact | undefined): string {
  if (!fact) return 'Not tested'
  if (fact.error) return `Failed: ${fact.error}`
  return fact.onLine ? 'Yes, but the browser said "online"' : 'Yes, browser said "offline"'
}

export function guideMeasurements(state: GuideState): Measurements {
  return {
    startedAt: state.startedAt,
    reopenedAt: state.launch?.at ?? null,
    browserOnlineAtLaunch: state.launch?.onLine ?? null,
    pageServedFrom: state.launch?.servedFrom ?? null,
    rearCameraOffline: factSummary(state.facts.camera),
    objectModelOffline: factSummary(state.facts.object),
    captureOffline: factSummary(state.facts.capture),
    optionalFaceModelOffline: factSummary(state.facts.face),
    optionalPoseModelOffline: factSummary(state.facts.pose),
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** Reads the saved guide. Returns null if it is damaged. */
export function parseGuide(raw: unknown): GuideState | null {
  if (!isObject(raw) || typeof raw.startedAt !== 'string') return null
  const state = startGuide(raw.startedAt)
  const { launch, facts, checks } = raw
  if (isObject(launch) && typeof launch.at === 'string' && typeof launch.onLine === 'boolean') {
    const servedFrom = launch.servedFrom === 'cache' || launch.servedFrom === 'network' ? launch.servedFrom : 'unknown'
    state.launch = { at: launch.at, onLine: launch.onLine, servedFrom }
  }
  if (isObject(facts)) {
    for (const id of FACT_IDS) {
      const f = facts[id]
      if (isObject(f) && typeof f.at === 'string' && typeof f.onLine === 'boolean') {
        state.facts[id] = { at: f.at, onLine: f.onLine, error: typeof f.error === 'string' ? f.error : null }
      }
    }
  }
  if (isObject(checks)) state.checks = { closed: checks.closed === true, airplane: checks.airplane === true }
  state.finished = raw.finished === true
  return state
}
