import type { CameraFacing, CaptureMethod, CaptureResult, MeasurementRow, Measurements, StreamProfileId, TestStatus } from '../shared/types'

let count = 0

export function newResult(method: CaptureMethod, facing: CameraFacing, profile: StreamProfileId | null): CaptureResult {
  count += 1
  return {
    id: `capture-${count}`,
    method,
    variant: null,
    facing,
    profile,
    requestedWidth: null,
    requestedHeight: null,
    decodedWidth: null,
    decodedHeight: null,
    mimeType: null,
    bytes: null,
    captureMs: null,
    previewAliveAfter: null,
    error: null,
    outcome: 'error',
    blob: null,
  }
}

/** Results with the same key replace each other, so the owner rating always belongs to one photo. */
export const resultKey = (r: CaptureResult): string => [r.method, r.variant, r.facing, r.profile].filter(Boolean).join(' ')

export function resultLabel(r: CaptureResult): string {
  const variant = r.variant === 'max-size' ? ', maximum size' : r.variant === 'no-size' ? ', no size' : ''
  return `${r.method.charAt(0)}${variant}, ${r.facing}${r.profile ? `, ${r.profile}` : ''}`
}

/** True for a photo that the app itself took from the live stream. */
export const isInAppCapture = (r: CaptureResult): boolean => r.method === 'A-takePhoto' || r.method === 'B-video-frame'

export const megapixels = (r: CaptureResult): number | null =>
  r.decodedWidth && r.decodedHeight ? Math.round((r.decodedWidth * r.decodedHeight) / 10_000) / 100 : null

/** Numbers only. The photo itself never goes here. */
export function toRow(r: CaptureResult): MeasurementRow {
  return {
    method: r.method,
    variant: r.variant,
    camera: r.facing,
    profile: r.profile,
    requestedWidth: r.requestedWidth,
    requestedHeight: r.requestedHeight,
    decodedWidth: r.decodedWidth,
    decodedHeight: r.decodedHeight,
    megapixels: megapixels(r),
    mime: r.mimeType,
    bytes: r.bytes,
    captureMs: r.captureMs,
    previewAliveAfter: r.previewAliveAfter,
    outcome: r.outcome,
    error: r.error,
  }
}

export const ROW_PREFIX = 'Result: '
export type ResultRows = Record<string, MeasurementRow[]>

/**
 * The saved rows of earlier captures. A "camera is not live" row has no variant and no photo.
 * A new result of the same camera and profile makes it obsolete.
 */
export function oldResultRows(measurements: Measurements, results: readonly CaptureResult[]): ResultRows {
  const rows: ResultRows = {}
  for (const [key, value] of Object.entries(measurements)) {
    if (!key.startsWith(ROW_PREFIX) || !Array.isArray(value)) continue
    const row = value[0]
    const obsolete = row?.method === 'A-takePhoto' && row.variant === null && results.some((r) => r.facing === row.camera && r.profile === row.profile)
    rows[key] = obsolete ? [] : value
  }
  return rows
}

/**
 * Status from the newest result of every camera, profile and variant.
 * A failure stays visible until the same combination works.
 */
export function summaryOfRows(rows: ResultRows): { status: TestStatus; errors: string[] } {
  const all = Object.entries(rows).flatMap(([key, [row]]) => (row ? [{ name: key.slice(ROW_PREFIX.length), row }] : []))
  const errors = all.flatMap(({ name, row }) => [
    ...(row.error ? [`${name}: ${String(row.error)}`] : []),
    ...(row.previewAliveAfter === false ? [`${name}: the preview stopped after the capture`] : []),
  ])
  const failed = all.some(({ row }) => row.outcome === 'error' || row.previewAliveAfter === false)
  return { status: failed ? 'fail' : all.some(({ row }) => row.outcome === 'ok') ? 'pass' : 'unsupported', errors }
}
