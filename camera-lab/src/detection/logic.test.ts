import { describe, expect, it } from 'vitest'
import { FrameGate, nextTimestamp, targetFrameSize } from './frameLogic'
import { attemptsAfter, loadPlan } from './loadPlan'
import { isInBox, mapObjects, mapPoints } from './mapResults'
import { addMarks, NO_MARKS } from './objectMarks'
import { PeriodCollector, periodRows, slowdownPercent } from './periods'

describe('targetFrameSize', () => {
  it('scales the longest side down and keeps the shape', () => {
    expect(targetFrameSize(1920, 1440, 640)).toEqual({ width: 640, height: 480 })
    expect(targetFrameSize(3024, 4032, 640)).toEqual({ width: 480, height: 640 })
  })
  it('never makes a frame larger, and needs a size', () => {
    expect(targetFrameSize(320, 240, 640)).toEqual({ width: 320, height: 240 })
    expect(targetFrameSize(0, 0, 640)).toBeNull()
  })
})

describe('FrameGate', () => {
  it('lets one frame through and drops the others until it is done', () => {
    const gate = new FrameGate()
    expect(gate.offer(null)).toEqual({ send: true, dropped: 0 })
    expect(gate.offer(null)).toEqual({ send: false, dropped: 1 })
    gate.done()
    expect(gate.offer(null)).toEqual({ send: true, dropped: 0 })
  })
  it('counts frames that gave no callback, but not frames before a restart', () => {
    const gate = new FrameGate()
    expect(gate.offer(100).dropped).toBe(0)
    gate.done()
    expect(gate.offer(104)).toEqual({ send: true, dropped: 3 })
    expect(gate.offer(106)).toEqual({ send: false, dropped: 2 })
    gate.done()
    gate.restart()
    expect(gate.offer(500).dropped).toBe(0)
    gate.done()
    expect(gate.offer(3).dropped).toBe(0)
  })
})

it('makes timestamps strictly increasing', () => {
  expect(nextTimestamp(10, 20)).toBe(20)
  expect(nextTimestamp(20, 20)).toBe(21)
  expect(nextTimestamp(20, 5)).toBe(21)
})

describe('load plan', () => {
  const text = (plan: ReturnType<typeof loadPlan>) => plan.map((a) => `${a.host} ${a.delegate}`)
  it('tries the worker before the page and the GPU before the CPU', () => {
    expect(text(loadPlan('GPU'))).toEqual(['worker GPU', 'worker CPU', 'main-thread GPU', 'main-thread CPU'])
    expect(text(loadPlan('CPU'))).toEqual(['worker CPU', 'main-thread CPU'])
  })
  it('skips the other processor if the worker itself is broken', () => {
    const [first, ...rest] = loadPlan('GPU')
    expect(text(attemptsAfter(rest, first!, true))).toEqual(['main-thread GPU', 'main-thread CPU'])
    expect(text(attemptsAfter(rest, first!, false))).toEqual(['worker CPU', 'main-thread GPU', 'main-thread CPU'])
  })
})

describe('result mapping', () => {
  it('normalises boxes and cuts them at the edge', () => {
    const raw = [
      { categories: [{ score: 0.8, index: 46, categoryName: 'cup' }], boundingBox: { originX: -64, originY: 120, width: 384, height: 480 } },
      { categories: [], boundingBox: { originX: 0, originY: 0, width: 1, height: 1 } },
      { categories: [{ score: 0.5, index: 7, categoryName: '' }], boundingBox: { originX: 0, originY: 0, width: 640, height: 480 } },
    ]
    expect(mapObjects(raw, 640, 480)).toEqual([
      { label: 'cup', score: 0.8, box: { x: 0, y: 0.25, width: 0.5, height: 0.75 } },
      { label: 'class 7', score: 0.5, box: { x: 0, y: 0, width: 1, height: 1 } },
    ])
  })
  it('gives null visibility when the model has none', () => {
    const raw = [[{ x: 0.1, y: 0.2, z: 0.3, visibility: 0 }]]
    expect(mapPoints(raw, false)[0]![0]!.visibility).toBeNull()
    expect(mapPoints(raw, true)[0]![0]!.visibility).toBe(0)
  })
  it('checks a point against a box', () => {
    const box = { x: 0.2, y: 0.2, width: 0.2, height: 0.2 }
    expect(isInBox({ x: 0.3, y: 0.3 }, box)).toBe(true)
    expect(isInBox({ x: 0.5, y: 0.3 }, box)).toBe(false)
  })
})

describe('PeriodCollector', () => {
  it('sorts results, drops and extra counters into periods', () => {
    let sensor = 100
    const c = new PeriodCollector(1000, 1000, () => ({ sensorEvents: sensor }))
    c.addResult(1100, { inferenceMs: 10, roundTripMs: 20 })
    c.addResult(1200, { inferenceMs: 30, roundTripMs: null })
    c.addDropped(1300)
    sensor = 160
    c.advance(2000)
    c.addResult(3500, { inferenceMs: 40, roundTripMs: 50 })
    const periods = c.finish(4000)
    expect(periods.map((p) => [p.period, p.results, p.dropped, p.medianMs, p.extra.sensorEvents])).toEqual([
      [1, 2, 1, 20, 60],
      [2, 0, 0, null, 0],
      [3, 1, 0, 40, 0],
    ])
    expect(periods[0]).toMatchObject({ seconds: 1, perSecond: 2, p95Ms: 30, roundTripMedianMs: 20 })
    expect(c.total(4000)).toMatchObject({ seconds: 3, results: 3, perSecond: 1, medianMs: 30, dropped: 1 })
    expect(slowdownPercent(periods)).toBe(100)
    expect(periodRows(periods)[0]).toMatchObject({ period: 1, sensorEvents: 60 })
  })
  it('keeps a rest period with its real length, but not a rest below one second', () => {
    const c = new PeriodCollector(0, 30_000)
    c.addResult(10, { inferenceMs: 5, roundTripMs: null })
    expect(c.finish(35_000).map((p) => p.seconds)).toEqual([30, 5])
    expect(new PeriodCollector(0, 30_000).finish(30_500)).toHaveLength(1)
  })
})

it('adds marks without boxes', () => {
  const item = { label: 'cup', confidence: 0.8, mark: 'Correct' as const, box: { x: 1 } }
  const once = addMarks({ medianMs: 3 }, [item, { label: 'car', confidence: 0.5, mark: 'Wrong' }], 2)
  expect(once).toEqual({
    markedResults: 1,
    markedCorrect: 1,
    markedWrong: 1,
    markedMissed: 2,
    marks: [
      { label: 'cup', confidence: 0.8, mark: 'Correct' },
      { label: 'car', confidence: 0.5, mark: 'Wrong' },
    ],
  })
  expect(addMarks(once, [item], 0)).toMatchObject({ markedResults: 2, markedCorrect: 2, markedMissed: 2 })
  expect(addMarks(NO_MARKS, [], 1)).toMatchObject({ markedResults: 1, markedMissed: 1, marks: [] })
})
