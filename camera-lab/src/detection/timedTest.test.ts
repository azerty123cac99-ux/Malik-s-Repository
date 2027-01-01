import { describe, expect, it } from 'vitest'
import { Observable } from '../shared/observable'
import type { CameraSnapshot, DetectionSnapshot } from '../shared/types'
import type { TimedSample } from './detectionService'
import { runTimedTestWith, type TimedTestOptions } from './timedTest'

function setup(options: Partial<TimedTestOptions> = {}) {
  let time = 0
  let hidden = false
  let tick = () => {}
  let sample: (s: TimedSample) => void = () => {}
  const camera = new Observable({ status: 'live', request: null } as unknown as CameraSnapshot)
  const detection = new Observable({ status: 'running', model: 'object', host: 'worker', activeDelegate: 'GPU', error: null } as unknown as DetectionSnapshot)
  const result = runTimedTestWith(
    {
      detection: Object.assign(detection, {
        onSample(l: (s: TimedSample) => void) {
          sample = l
          return () => {
            sample = () => {}
          }
        },
      }),
      camera,
      isHidden: () => hidden,
      onHidden: () => () => {},
      wakeLock: () => ({ describe: () => 'Unsupported', release: () => {} }),
      now: () => time,
      every(_ms, t) {
        tick = t
        return () => {
          tick = () => {}
        }
      },
    },
    { durationMs: 4000, periodMs: 2000, ...options },
  )
  /** One result each 100 ms. */
  const play = (ms: number, results = true) => {
    for (const end = time + ms; time < end; ) {
      time += 100
      if (results) sample({ kind: 'result', atMs: time, inferenceMs: 20, roundTripMs: 30 })
      tick()
    }
  }
  return { result, play, camera, detection, hide: () => (hidden = true) }
}

describe('runTimedTest', () => {
  it('is valid after the full time and does not count the warm-up', async () => {
    const t = setup()
    t.play(5000)
    const r = await t.result
    expect(r).toMatchObject({ valid: true, invalidReason: null, warmupResults: 5, wakeLock: 'Unsupported' })
    expect(r.periods.map((p) => [p.seconds, p.perSecond])).toEqual([
      [2, 9.5],
      [2, 10],
    ])
  })

  it.each([
    ['The page was hidden', (t: ReturnType<typeof setup>) => t.hide()],
    ['The camera stopped (ended)', (t: ReturnType<typeof setup>) => t.camera.update({ status: 'ended' })],
    ['The detection failed: lost', (t: ReturnType<typeof setup>) => t.detection.update({ status: 'error', error: 'lost' })],
    ['The model or the processor changed', (t: ReturnType<typeof setup>) => t.detection.update({ host: 'main-thread' })],
  ])('is invalid: %s', async (reason, act) => {
    const t = setup()
    t.play(3000)
    act(t)
    t.play(100, false)
    const r = await t.result
    expect(r).toMatchObject({ valid: false, invalidReason: reason })
    expect(r.periods).toHaveLength(1)
  })

  it('is invalid without results, after a cancel and after an extra fault', async () => {
    const stalled = setup({ durationMs: 60_000 })
    stalled.play(1000)
    stalled.play(11_000, false)
    expect((await stalled.result).invalidReason).toBe('No detection result for 10 seconds')

    const controller = new AbortController()
    const cancelled = setup({ signal: controller.signal })
    controller.abort()
    expect((await cancelled.result).invalidReason).toBe('Cancelled by the owner')

    const faulty = setup({ getFault: () => 'Sensors stopped' })
    faulty.play(100)
    expect(await faulty.result).toMatchObject({ valid: false, invalidReason: 'Sensors stopped', periods: [] })
  })
})
