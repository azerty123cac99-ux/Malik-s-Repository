import { describe, expect, it } from 'vitest'
import { planControls, readBackMatches } from './controls'

const plan = (caps: object, settings: object, name: string) => planControls(caps, settings).find((p) => p.name === name)!

describe('planControls', () => {
  it('reports absent controls with no target', () => {
    expect(plan({}, {}, 'exposureCompensation')).toMatchObject({ capability: null, targets: [] })
    expect(plan({ torch: false }, {}, 'torch')).toMatchObject({ capability: null, targets: [] })
  })
  it('chooses a target that differs from the current value and stays in range', () => {
    expect(plan({ zoom: { min: 1, max: 10, step: 0.1 } }, { zoom: 1 }, 'zoom').targets[0]).toBeCloseTo(2)
    expect(plan({ zoom: { min: 1, max: 1.5 } }, { zoom: 1 }, 'zoom').targets).toEqual([1.5])
    expect(plan({ exposureCompensation: { min: -2, max: 2, step: 0.5 } }, { exposureCompensation: 0 }, 'exposureCompensation').targets).toEqual([2])
    expect(plan({ iso: { min: 50, max: 50 } }, { iso: 50 }, 'iso').targets).toEqual([])
  })
  it('tries each other mode, and the opposite torch state', () => {
    expect(plan({ whiteBalanceMode: ['manual', 'continuous'] }, { whiteBalanceMode: 'continuous' }, 'whiteBalanceMode').targets).toEqual(['manual'])
    expect(plan({ torch: true }, { torch: false }, 'torch').targets).toEqual([true])
    expect(plan({ torch: [false, true] }, { torch: false }, 'torch').targets).toEqual([true])
  })
})

it('accepts only a value that was read back', () => {
  expect(readBackMatches(2, 2.04, 0.05)).toBe(true)
  expect(readBackMatches(2, 1, 0.05)).toBe(false)
  expect(readBackMatches(2, undefined, 0.05)).toBe(false)
  expect(readBackMatches('manual', 'continuous', 0)).toBe(false)
  expect(readBackMatches(true, true, 0)).toBe(true)
})
