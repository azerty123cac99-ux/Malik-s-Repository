import type { Measurements, MeasurementRow, Scalar, TestRecord } from '../shared/types'

/**
 * Last line of defence before storage and before the report.
 * Modules must not put private data here, but this removes it if they do.
 */
const FORBIDDEN_KEY = /device_?id|group_?id|landmark|latitude|longitude|location|geo|gps|blob|image_?data|data_?url|photo_?data|thumbnail/i
const MAX_TEXT = 600

export function redactText(text: string): string {
  const clean = text
    .replace(/data:[\w.+-]+\/[\w.+-]+[;,][^\s"')]*/gi, '[removed data URL]')
    .replace(/blob:[^\s"')]+/gi, '[removed blob URL]')
    // Camera and group IDs are long hex or UUID strings. Long base64 can be image data.
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[removed ID]')
    .replace(/\b[0-9a-f]{32,}\b/gi, '[removed ID]')
    .replace(/[A-Za-z0-9+/_-]{80,}={0,2}/g, '[removed data]')
  return clean.length > MAX_TEXT ? `${clean.slice(0, MAX_TEXT)}… [cut]` : clean
}

function redactScalar(value: unknown): Scalar | undefined {
  if (value === null || typeof value === 'boolean') return value
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string') return redactText(value)
  return undefined
}

function redactRow(row: unknown): MeasurementRow {
  const out: MeasurementRow = {}
  if (typeof row !== 'object' || row === null) return out
  for (const [key, value] of Object.entries(row)) {
    if (FORBIDDEN_KEY.test(key)) continue
    const clean = redactScalar(value)
    if (clean !== undefined) out[key] = clean
  }
  return out
}

/** Keeps scalars and flat rows of scalars only. Everything else is dropped. */
export function redactMeasurements(input: unknown): Measurements {
  const out: Measurements = {}
  if (typeof input !== 'object' || input === null) return out
  for (const [key, value] of Object.entries(input)) {
    if (FORBIDDEN_KEY.test(key)) continue
    if (Array.isArray(value)) out[key] = value.slice(0, 200).map(redactRow)
    else {
      const clean = redactScalar(value)
      if (clean !== undefined) out[key] = clean
    }
  }
  return out
}

export function redactRecord(record: TestRecord): TestRecord {
  return {
    status: record.status,
    measurements: redactMeasurements(record.measurements),
    errors: record.errors.slice(-20).map(redactText),
    answers: Object.fromEntries(Object.entries(record.answers).map(([q, a]) => [redactText(q), redactText(a)])),
    updatedAt: record.updatedAt,
  }
}
