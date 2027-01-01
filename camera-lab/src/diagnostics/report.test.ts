import { describe, expect, it } from 'vitest'
import { redactMeasurements, redactText } from './redact'
import { buildReport, reportToText, type ReportInput } from './report'
import { median, percentile } from './stats'
import { parseResults } from './store'
import { TEST_DEFS } from './tests'

const SECRET_ID = 'a'.repeat(64)
const UUID = '123e4567-e89b-12d3-a456-426614174000'

const input = (measurements: object, errors: string[] = []): ReportInput => ({
  appVersion: '0.1.0+abc',
  createdAt: '2027-01-01T00:00:00.000Z',
  owner: { iphoneModel: 'iPhone 15', iosVersion: '' },
  results: {
    safari: {
      'camera-rear': { status: 'pass', measurements: measurements as never, errors, answers: { 'Upright?': 'Yes' }, updatedAt: '2027-01-01T00:00:00.000Z' },
    },
    standalone: {},
  },
})

describe('report', () => {
  it('lists every test in both contexts, and "Not tested" for missing ones', () => {
    const report = buildReport(input({ width: 1920 }))
    expect(report.contexts.safari.tests).toHaveLength(TEST_DEFS.length)
    expect(report.contexts.standalone.tests.every((t) => t.status === 'not-tested')).toBe(true)
    const text = reportToText(report)
    expect(text).toContain('[Pass] Rear camera opens')
    expect(text).toContain('width: 1920')
    expect(text).toContain('Owner: Upright? -> Yes')
    expect(JSON.parse(text.split('=== JSON ===\n')[1]!)).toEqual(report)
  })

  it('removes private data in the text and in the JSON', () => {
    const text = reportToText(
      buildReport(
        input(
          {
            deviceId: SECRET_ID,
            cameraDeviceId: 'x',
            group_id: 'y',
            faceLandmarks: [{ x: 1 }],
            latitude: 48.1,
            photoBlob: 'z',
            note: `camera ${SECRET_ID} ${UUID}`,
            image: `data:image/jpeg;base64,${'QUJD'.repeat(50)}`,
            link: 'blob:https://camera-lab.example/123',
            rows: [{ ms: 1, deviceId: SECRET_ID, nested: { x: 1 } }],
            nested: { x: 1 },
          },
          [`OverconstrainedError: ${SECRET_ID}`],
        ),
      ),
    )
    for (const bad of [SECRET_ID, UUID, 'andmark', 'latitude', '48.1', 'base64', 'blob:', 'QUJDQUJD', 'deviceId', 'nested']) expect(text).not.toContain(bad)
    expect(text).toContain('OverconstrainedError')
  })
})

describe('redaction', () => {
  it('keeps normal text, and cuts very long text', () => {
    const ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
    expect(redactText(ua)).toBe(ua)
    expect(redactText('word '.repeat(500)).length).toBeLessThan(620)
  })
  it('changes numbers that JSON cannot hold to null', () => {
    expect(redactMeasurements({ a: Number.NaN, b: 1, c: undefined })).toEqual({ a: null, b: 1 })
  })
})

it('ignores damaged storage', () => {
  expect(parseResults('x')).toEqual({})
  expect(parseResults({ 'camera-rear': { status: 'great' }, other: { status: 'pass' } })).toEqual({})
  expect(parseResults({ 'camera-rear': { status: 'pass', errors: [1, 'e'] } })['camera-rear']).toMatchObject({ status: 'pass', errors: ['e'], answers: {} })
})

it('computes median and nearest-rank percentile', () => {
  expect(median([])).toBeNull()
  expect(median([3, 1, 2])).toBe(2)
  expect(median([4, 1, 2, 3])).toBe(2.5)
  expect(percentile([], 95)).toBeNull()
  expect(percentile(Array.from({ length: 100 }, (_, i) => i + 1), 95)).toBe(95)
  expect(percentile([7], 95)).toBe(7)
})
