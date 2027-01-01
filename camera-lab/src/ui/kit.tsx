import type { ButtonHTMLAttributes, ReactNode } from 'react'
import type { Scalar, TestStatus } from '../shared/types'
import { recordTest, useTest } from '../diagnostics/store'
import { TEST_DEFS, type TestId } from '../diagnostics/tests'

export function Button({ variant = 'normal', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'normal' | 'danger' }) {
  return <button type="button" {...rest} className={`btn btn-${variant}`} />
}

/** Buttons side by side; they wrap on a narrow screen. */
export function Actions({ children }: { children: ReactNode }) {
  return <div className="actions">{children}</div>
}

/** One numbered step inside a panel. */
export function Step({ n, title, children }: { n: string; title: string; children: ReactNode }) {
  return (
    <section className="step">
      <h3>
        <span className="step-n">{n}</span> {title}
      </h3>
      {children}
    </section>
  )
}

export function Note({ kind = 'info', children }: { kind?: 'info' | 'warn' | 'error'; children: ReactNode }) {
  return (
    <div className={`note note-${kind}`} role={kind === 'error' ? 'alert' : undefined}>
      {children}
    </div>
  )
}

export function formatValue(value: Scalar | undefined): string {
  if (value === null || value === undefined || value === '') return 'Not available'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  return String(value)
}

/** Label/value list. null shows "Not available". */
export function Values({ rows }: { rows: ReadonlyArray<readonly [label: string, value: Scalar | undefined]> }) {
  return (
    <dl className="values">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{formatValue(value)}</dd>
        </div>
      ))}
    </dl>
  )
}

const STATUS_TEXT: Record<TestStatus, string> = { pass: 'Pass', fail: 'Fail', unsupported: 'Unsupported', 'not-tested': 'Not tested' }

export function StatusBadge({ status }: { status: TestStatus }) {
  return <span className={`badge badge-${status}`}>{STATUS_TEXT[status]}</span>
}

/** Title and status of a test, from the results of this context. */
export function TestLine({ id }: { id: TestId }) {
  const record = useTest(id)
  const def = TEST_DEFS.find((d) => d.id === id)
  return (
    <div className="test-line">
      <span>{def?.title}</span>
      <StatusBadge status={record.status} />
    </div>
  )
}

/** Large one-of-many selector. */
export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string
  value: T | null
  options: ReadonlyArray<{ value: T; label: string }>
  onChange: (value: T) => void
  disabled?: boolean
}) {
  return (
    <fieldset className="choice" disabled={disabled}>
      <legend>{label}</legend>
      <div className="choice-options">
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

/** Question for the owner. The answer is stored in the record of the test. */
export function OwnerQuestion({
  testId,
  question,
  options = ['Yes', 'No'],
  onAnswer,
  disabled,
}: {
  testId: TestId
  question: string
  options?: readonly string[]
  /** Use it to set the status. By default only the answer is stored. */
  onAnswer?: (answer: string) => void
  disabled?: boolean
}) {
  const record = useTest(testId)
  return (
    <Choice
      label={question}
      value={record.answers[question] ?? null}
      options={options.map((o) => ({ value: o, label: o }))}
      disabled={disabled}
      onChange={(answer) => {
        recordTest(testId, { answers: { [question]: answer } })
        onAnswer?.(answer)
      }}
    />
  )
}
