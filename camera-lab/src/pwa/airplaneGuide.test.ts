import { describe, expect, it } from 'vitest'
import { evaluateGuide, guideMeasurements, parseGuide, startGuide, withFact, withLaunch, type Fact, type FactId, type GuideState } from './airplaneGuide'

const START = '2027-01-01T10:00:00.000Z'
const LATER = '2027-01-01T10:05:00.000Z'
const fact = (patch: Partial<Fact> = {}): Fact => ({ at: LATER, onLine: false, error: null, ...patch })
const launched = () => withLaunch(startGuide(START), { at: LATER, onLine: false, servedFrom: 'cache' })

function complete(facts: FactId[] = ['camera', 'object', 'capture']): GuideState {
  const state = facts.reduce((s, id) => withFact(s, id, fact()), launched())
  return { ...state, checks: { closed: true, airplane: true } }
}

describe('airplane guide', () => {
  it('passes with the owner answer and all required facts, without face and pose', () => {
    expect(evaluateGuide(complete(), true)).toEqual({ status: 'pass', open: [], contradictions: [] })
  })

  it('does not fail when face or pose fails, but reports it', () => {
    const state = withFact(complete(), 'face', fact({ error: 'Error: no memory' }))
    expect(evaluateGuide(state, true).status).toBe('pass')
    expect(guideMeasurements(state).optionalFaceModelOffline).toBe('Failed: Error: no memory')
    expect(guideMeasurements(state).optionalPoseModelOffline).toBe('Not tested')
  })

  it('fails when the owner says no', () => expect(evaluateGuide(complete(), false).status).toBe('fail'))

  it('does not pass with an open step', () => {
    const result = evaluateGuide(complete(['camera', 'capture']), true)
    expect(result.status).toBe('not-tested')
    expect(result.open).toEqual(['Object model loaded'])
  })

  it('does not pass when a measured fact disagrees', () => {
    const online = withLaunch(startGuide(START), { at: LATER, onLine: true, servedFrom: 'network' })
    expect(evaluateGuide({ ...complete(), launch: online.launch }, true)).toMatchObject({ status: 'not-tested', contradictions: { length: 2 } })
    const failed = withFact(complete(['camera', 'capture']), 'object', fact({ error: 'TypeError: Load failed' }))
    expect(evaluateGuide(failed, true).status).toBe('not-tested')
  })

  it('ignores the page that started the guide, and facts before the app opens again', () => {
    const state = startGuide(START)
    expect(withLaunch(state, { at: '2027-01-01T09:59:00.000Z', onLine: false, servedFrom: 'cache' })).toBe(state)
    expect(withFact(state, 'camera', fact())).toBe(state)
  })

  it('replaces an online launch and its facts, but keeps an offline launch', () => {
    const online = withFact(withLaunch(startGuide(START), { at: LATER, onLine: true, servedFrom: 'cache' }), 'camera', fact({ onLine: true }))
    const next = withLaunch(online, { at: '2027-01-01T10:09:00.000Z', onLine: false, servedFrom: 'cache' })
    expect(next.launch?.onLine).toBe(false)
    expect(next.facts).toEqual({})
    expect(withLaunch(next, { at: '2027-01-01T10:20:00.000Z', onLine: false, servedFrom: 'cache' })).toBe(next)
  })

  it('lets a new try replace an error, but not a good result', () => {
    const failed = withFact(launched(), 'object', fact({ error: 'x' }))
    const good = withFact(failed, 'object', fact())
    expect(good.facts.object?.error).toBeNull()
    expect(withFact(good, 'object', fact({ error: 'y' }))).toBe(good)
  })

  it('survives storage and refuses damaged data', () => {
    expect(parseGuide(JSON.parse(JSON.stringify(complete())))).toEqual(complete())
    for (const bad of [null, 'x', {}, { startedAt: 5 }]) expect(parseGuide(bad)).toBeNull()
  })
})
