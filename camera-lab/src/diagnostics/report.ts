import type { DisplayContext, MeasurementRow, Measurements, Scalar, TestRecord, TestStatus } from '../shared/types'
import { redactRecord, redactText } from './redact'
import { TEST_DEFS, type TestId } from './tests'

export interface ReportInput {
  appVersion: string
  createdAt: string
  owner: { iphoneModel: string; iosVersion: string }
  results: Record<DisplayContext, Partial<Record<TestId, TestRecord>>>
}

export interface Report {
  app: 'camera-lab'
  appVersion: string
  createdAt: string
  iphoneModel: string
  iosVersion: string
  contexts: Record<DisplayContext, { tests: Array<{ id: TestId; group: string; title: string; priority: string } & TestRecord> }>
}

const STATUS: Record<TestStatus, string> = { pass: 'Pass', fail: 'Fail', unsupported: 'Unsupported', 'not-tested': 'Not tested' }
const CONTEXT: Record<DisplayContext, string> = { safari: 'SAFARI (BROWSER TAB)', standalone: 'STANDALONE (HOME SCREEN APP)' }

export function buildReport(input: ReportInput): Report {
  const tests = (context: DisplayContext) => ({
    tests: TEST_DEFS.map(({ id, group, title, priority }) => {
      const record = input.results[context][id] ?? { status: 'not-tested', measurements: {}, errors: [], answers: {}, updatedAt: '' }
      return { id, group, title, priority, ...redactRecord(record) }
    }),
  })
  return {
    app: 'camera-lab',
    appVersion: input.appVersion,
    createdAt: input.createdAt,
    iphoneModel: redactText(input.owner.iphoneModel),
    iosVersion: redactText(input.owner.iosVersion),
    contexts: { safari: tests('safari'), standalone: tests('standalone') },
  }
}

const value = (v: Scalar) => (v === null ? 'not available' : typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v))
const row = (r: MeasurementRow) =>
  Object.entries(r)
    .map(([k, v]) => `${k}=${value(v)}`)
    .join(', ')

function measurementLines(measurements: Measurements): string[] {
  return Object.entries(measurements).flatMap(([key, v]) =>
    Array.isArray(v) ? [`    ${key}:`, ...v.map((r, i) => `      ${i + 1}. ${row(r)}`)] : [`    ${key}: ${value(v)}`],
  )
}

export function reportToText(report: Report): string {
  const lines = [
    'CAMERA LAB REPORT',
    `App version: ${report.appVersion}`,
    `Created: ${report.createdAt}`,
    `iPhone model (typed by owner): ${report.iphoneModel || 'not given'}`,
    `iOS version (typed by owner): ${report.iosVersion || 'not given'}`,
  ]
  for (const context of ['safari', 'standalone'] as const) {
    lines.push('', `=== ${CONTEXT[context]} ===`)
    const { tests } = report.contexts[context]
    const count = (s: TestStatus) => tests.filter((t) => t.status === s).length
    lines.push(`Pass ${count('pass')}, Fail ${count('fail')}, Unsupported ${count('unsupported')}, Not tested ${count('not-tested')}`)
    let group = ''
    for (const t of tests) {
      if (t.group !== group) lines.push('', (group = t.group))
      lines.push(`  [${STATUS[t.status]}] ${t.title}`)
      lines.push(...measurementLines(t.measurements))
      for (const [q, a] of Object.entries(t.answers)) lines.push(`    Owner: ${q} -> ${a}`)
      for (const e of t.errors) lines.push(`    Error: ${e}`)
    }
  }
  return [...lines, '', '=== JSON ===', JSON.stringify(report)].join('\n')
}
