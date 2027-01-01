import { useSyncExternalStore } from 'react'
import { Observable } from '../shared/observable'
import { readJson, writeJson } from '../shared/safeStorage'
import type { DisplayContext, TestPatch, TestRecord } from '../shared/types'
import { detectDisplayContext } from './context'
import { redactRecord } from './redact'
import { TEST_DEFS, type TestId } from './tests'

export type ContextResults = Partial<Record<TestId, TestRecord>>

export interface OwnerInfo {
  iphoneModel: string
  iosVersion: string
}

export interface LabState {
  context: DisplayContext
  results: Record<DisplayContext, ContextResults>
  owner: OwnerInfo
  /** False if localStorage refused the last save. */
  saved: boolean
  /** Names of tests that run now. An update must not reload the page during a test. */
  busy: readonly string[]
}

const KEY = 'camera-lab.results.v1'

function emptyRecord(): TestRecord {
  return { status: 'not-tested', measurements: {}, errors: [], answers: {}, updatedAt: '' }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Accepts only known tests and well-formed records from storage. */
export function parseResults(raw: unknown): ContextResults {
  const out: ContextResults = {}
  if (!isObject(raw)) return out
  for (const { id } of TEST_DEFS) {
    const r = raw[id]
    if (!isObject(r)) continue
    const status = r.status
    if (status !== 'pass' && status !== 'fail' && status !== 'unsupported' && status !== 'not-tested') continue
    out[id] = redactRecord({
      status,
      measurements: isObject(r.measurements) ? (r.measurements as TestRecord['measurements']) : {},
      errors: Array.isArray(r.errors) ? r.errors.filter((e): e is string => typeof e === 'string') : [],
      answers: isObject(r.answers)
        ? Object.fromEntries(Object.entries(r.answers).filter((e): e is [string, string] => typeof e[1] === 'string'))
        : {},
      updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : '',
    })
  }
  return out
}

function load(): LabState {
  const raw = readJson(KEY)
  const saved = isObject(raw) ? raw : {}
  const results = isObject(saved.results) ? saved.results : {}
  const owner = isObject(saved.owner) ? saved.owner : {}
  return {
    context: detectDisplayContext(),
    results: { safari: parseResults(results.safari), standalone: parseResults(results.standalone) },
    owner: {
      iphoneModel: typeof owner.iphoneModel === 'string' ? owner.iphoneModel : '',
      iosVersion: typeof owner.iosVersion === 'string' ? owner.iosVersion : '',
    },
    saved: true,
    busy: [],
  }
}

let state: Observable<LabState> | null = null
/** Created on first use, so that pure tests can import this file without a browser. */
function store(): Observable<LabState> {
  return (state ??= new Observable(load()))
}

function save(next: LabState): void {
  const saved = writeJson(KEY, { results: next.results, owner: next.owner })
  store().set({ ...next, saved })
}

export function getLabState(): LabState {
  return store().getSnapshot()
}

/**
 * Merges a patch into the record of the current context (Safari or standalone).
 * measurements and answers merge by key. errors and status replace the old value.
 */
export function recordTest(id: TestId, patch: TestPatch): void {
  const current = getLabState()
  const old = current.results[current.context][id] ?? emptyRecord()
  const next = redactRecord({
    status: patch.status ?? old.status,
    measurements: { ...old.measurements, ...patch.measurements },
    errors: patch.errors ?? old.errors,
    answers: { ...old.answers, ...patch.answers },
    updatedAt: new Date().toISOString(),
  })
  save({
    ...current,
    results: { ...current.results, [current.context]: { ...current.results[current.context], [id]: next } },
  })
}

export function setOwnerInfo(owner: Partial<OwnerInfo>): void {
  const current = getLabState()
  save({ ...current, owner: { ...current.owner, ...owner } })
}

/**
 * Keeps three records. The cold-launch counter needs many launches and has its own undo button.
 * The environment and the offline check are measured only when the app opens.
 */
export function clearContextResults(): void {
  const current = getLabState()
  const old = current.results[current.context]
  const kept: ContextResults = {}
  for (const id of ['environment', 'cold-launch', 'offline-ready'] as const) if (old[id]) kept[id] = old[id]
  save({ ...current, results: { ...current.results, [current.context]: kept } })
}

/** Marks a test as running. Call the returned function when it ends. */
export function beginBusy(name: string): () => void {
  const token = name
  store().update({ busy: [...getLabState().busy, token] })
  let released = false
  return () => {
    if (released) return
    released = true
    const busy = [...getLabState().busy]
    const index = busy.indexOf(token)
    if (index >= 0) busy.splice(index, 1)
    store().update({ busy })
  }
}

export function useLab(): LabState {
  return useSyncExternalStore((l) => store().subscribe(l), getLabState)
}

/** Record of one test in the current context. */
export function useTest(id: TestId): TestRecord {
  const lab = useLab()
  return lab.results[lab.context][id] ?? EMPTY
}
const EMPTY = emptyRecord()
