import { describe, expect, it } from 'vitest'
import { analysisSize, analyzeRgba, clippedMask, compareExposure } from './analyze'
import { EXPOSURE_CONFIG as C } from './config'

const px = (...colors: Array<[number, number, number]>) => new Uint8ClampedArray(colors.flatMap((c) => [...c, 255]))

describe('analyzeRgba', () => {
  it('counts black, white and mean', () => {
    const s = analyzeRgba(px([0, 0, 0], [255, 255, 255], [128, 128, 128], [128, 128, 128]), 2, 2, C)
    expect(s.nearBlackPct).toBe(25)
    expect(s.nearWhitePct).toBe(25)
    expect(s.clippedPct).toBe(25)
    expect(s.mean).toBeCloseTo((255 + 256) / 4, 6)
    expect(s.histogram[0]).toBe(1)
    expect(s.histogram[32]).toBe(2)
    expect(s.histogram[63]).toBe(1)
    expect(s.histogram.reduce((a, b) => a + b)).toBe(4)
  })

  it('sees one clipped colour channel that is not near white', () => {
    const s = analyzeRgba(px([255, 60, 0]), 1, 1, C)
    expect(s.nearWhitePct).toBe(0)
    expect(s.clippedPct).toBe(100)
  })

  it('includes the threshold values', () => {
    const s = analyzeRgba(px([8, 8, 8], [9, 9, 9], [247, 247, 247], [246, 246, 246]), 4, 1, { ...C, nearBlackMax: 8.001, nearWhiteMin: 246.999 })
    expect(s.nearBlackPct).toBe(25)
    expect(s.nearWhitePct).toBe(25)
  })

  it('refuses data of the wrong size', () => {
    expect(() => analyzeRgba(new Uint8ClampedArray(4), 2, 2, C)).toThrow(RangeError)
    expect(() => analyzeRgba(new Uint8ClampedArray(0), 0, 0, C)).toThrow(RangeError)
  })
})

it('marks only clipped pixels', () => {
  expect([...clippedMask(px([255, 0, 0], [100, 100, 100]), C)]).toEqual([255, 40, 40, 255, 0, 0, 0, 0])
})

describe('compareExposure', () => {
  it('gives photo minus live, independent of the image size', () => {
    const dark = analyzeRgba(px([0, 0, 0]), 1, 1, C)
    const bright = analyzeRgba(px([255, 255, 255], [255, 255, 255]), 2, 1, C)
    const d = compareExposure(dark, bright)
    expect(d.mean).toBeCloseTo(255, 6)
    expect(d.nearBlackPct).toBe(-100)
    expect(d.histogramOverlap).toBe(0)
    expect(compareExposure(bright, bright).histogramOverlap).toBe(1)
  })
})

it('computes the analysis size', () => {
  expect(analysisSize(1920, 1440, 160)).toEqual({ width: 160, height: 120 })
  expect(analysisSize(1080, 1920, 160)).toEqual({ width: 160, height: 284 })
  expect(analysisSize(100, 50, 160)).toEqual({ width: 100, height: 50 })
  expect(analysisSize(0, 0, 160)).toBeNull()
})
