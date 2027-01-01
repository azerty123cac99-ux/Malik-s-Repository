import { describe, expect, it } from 'vitest'
import { methodState, nextMethod, type CaptureFeatures } from './fallback'
import { canvasSizes } from './mirror'
import type { CaptureResult } from '../shared/types'
import { megapixels, newResult, oldResultRows, resultKey, ROW_PREFIX, summaryOfRows, toRow } from './result'
import { keepLatest } from './captureStore'
import { withTimeout } from './timeout'
import { clampView, layoutImage, panView, zoomAt } from './zoom'

const all: CaptureFeatures = { imageCapture: true, takePhoto: true, streamLive: true, canvasToBlob: true, fileInput: true }

describe('capture fallback', () => {
  it('goes A, B, C and then stops', () => {
    expect(nextMethod(all, [])).toBe('A-takePhoto')
    expect(nextMethod(all, ['A-takePhoto'])).toBe('B-video-frame')
    expect(nextMethod(all, ['A-takePhoto', 'B-video-frame'])).toBe('C-native-camera')
    expect(nextMethod(all, ['A-takePhoto', 'B-video-frame', 'C-native-camera'])).toBeNull()
  })
  it('skips A if takePhoto is missing', () => {
    expect(nextMethod({ ...all, takePhoto: false }, [])).toBe('B-video-frame')
    expect(methodState('A-takePhoto', { ...all, imageCapture: false })).toMatchObject({ available: false, unsupported: true })
  })
  it('only C works without a stream, and that is not "unsupported"', () => {
    const off = { ...all, streamLive: false }
    expect(nextMethod(off, [])).toBe('C-native-camera')
    expect(methodState('B-video-frame', off)).toMatchObject({ available: false, unsupported: false })
  })
})

describe('capture results', () => {
  const make = (patch: object) => ({ ...newResult('A-takePhoto', 'rear', 'high'), ...patch })
  const rows = (...results: CaptureResult[]) => Object.fromEntries(results.map((r) => [`${ROW_PREFIX}${resultKey(r)}`, [toRow(r)]]))
  const ok = make({ outcome: 'ok', variant: 'max-size' })
  it('makes a status from all rows', () => {
    expect(summaryOfRows(rows(ok, make({ outcome: 'unsupported', variant: 'no-size' }))).status).toBe('pass')
    expect(summaryOfRows(rows(make({ outcome: 'unsupported' }))).status).toBe('unsupported')
  })
  it('a dead preview after the capture is a failure with a text', () => {
    const summary = summaryOfRows(rows(make({ outcome: 'ok', previewAliveAfter: false })))
    expect(summary.status).toBe('fail')
    expect(summary.errors[0]).toContain('preview stopped')
  })
  it('a good front photo does not hide a rear failure, but the same combination does replace it', () => {
    const bad = make({ outcome: 'error', error: 'NotReadableError', variant: 'max-size' })
    const front = make({ outcome: 'ok', variant: 'max-size', facing: 'front' })
    expect(summaryOfRows({ ...oldResultRows(rows(bad), [front]), ...rows(front) })).toMatchObject({ status: 'fail', errors: ['A-takePhoto max-size rear high: NotReadableError'] })
    expect(summaryOfRows({ ...oldResultRows(rows(bad, front), [ok]), ...rows(ok) }).status).toBe('pass')
  })
  it('a "camera is not live" row goes away after a real result', () => {
    const notLive = make({ outcome: 'error', error: 'The camera is not live' })
    expect(summaryOfRows({ ...oldResultRows(rows(notLive), [ok]), ...rows(ok) })).toEqual({ status: 'pass', errors: [] })
  })
  it('the row has no photo', () => {
    const row = toRow(make({ blob: new Blob(['x']), decodedWidth: 4032, decodedHeight: 3024 }))
    expect(Object.values(row).some((v) => typeof v === 'object' && v !== null)).toBe(false)
    expect(row.megapixels).toBe(12.19)
    expect(megapixels(make({}))).toBeNull()
  })
})

it('keepLatest removes the oldest, but never the last one of a method', () => {
  const items = ['C', 'A', 'A', 'B', 'B'].map((method, i) => ({ method, i }))
  expect(keepLatest(items, 4, (x) => x.method)).toEqual(items.filter((x) => x.i !== 1))
  expect(keepLatest(items, 3, (x) => x.method).map((x) => x.i)).toEqual([0, 2, 4])
})

it('mirror sizes start at the original and keep the shape', () => {
  expect(canvasSizes(4032, 3024)[0]).toEqual({ width: 4032, height: 3024 })
  const big = canvasSizes(8064, 6048)
  expect(big[1]!.width * big[1]!.height).toBeLessThanOrEqual(16_777_216)
  expect(big[1]!.width / big[1]!.height).toBeCloseTo(4 / 3, 2)
  expect(canvasSizes(640, 480)).toHaveLength(1)
})

it('withTimeout gives a clear error and passes other results on', async () => {
  await expect(withTimeout(new Promise(() => {}), 5, 'takePhoto')).rejects.toThrow('takePhoto gave no result')
  await expect(withTimeout(Promise.resolve(3), 50, 'x')).resolves.toBe(3)
})

describe('zoom view', () => {
  const image = { width: 400, height: 300 }
  const box = { width: 400, height: 600 }
  it('fits and centres the image at zoom 1', () => {
    expect(layoutImage(image, box, { zoom: 1, cx: 0.5, cy: 0.5 })).toEqual({ left: 0, top: 150, width: 400, height: 300 })
  })
  it('keeps the point under the finger', () => {
    const view = zoomAt(image, box, { zoom: 1, cx: 0.5, cy: 0.5 }, 4, { x: 100, y: 200 })
    const l = layoutImage(image, box, view)
    expect((100 - l.left) / l.width).toBeCloseTo(0.25)
    expect((200 - l.top) / l.height).toBeCloseTo(50 / 300)
  })
  it('limits zoom and position', () => {
    expect(clampView({ zoom: 0.2, cx: -1, cy: 3 })).toEqual({ zoom: 1, cx: 0, cy: 1 })
    expect(panView(image, box, { zoom: 1, cx: 0.5, cy: 0.5 }, 100, 0).cx).toBe(0.25)
  })
})
