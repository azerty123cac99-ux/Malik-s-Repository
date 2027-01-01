import { useRef, useState } from 'react'
import { buildReport, reportToText } from '../diagnostics/report'
import { clearContextResults, getLabState, useLab } from '../diagnostics/store'
import { TEST_DEFS } from '../diagnostics/tests'
import { exactError } from '../shared/errors'
import type { DisplayContext, TestStatus } from '../shared/types'
import { Actions, Button, Note, StatusBadge, Step } from './kit'

function currentReport(): string {
  const { owner, results } = getLabState()
  return reportToText(buildReport({ appVersion: __APP_VERSION__, createdAt: new Date().toISOString(), owner, results }))
}

const NAMES: Record<DisplayContext, string> = { safari: 'Safari', standalone: 'Home Screen app' }

export function ReportPanel() {
  const lab = useLab()
  const [message, setMessage] = useState<{ kind: 'info' | 'error'; text: string } | null>(null)
  const [text, setText] = useState<string | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)
  const other: DisplayContext = lab.context === 'safari' ? 'standalone' : 'safari'

  async function copy() {
    const report = currentReport()
    try {
      await navigator.clipboard.writeText(report)
      setMessage({ kind: 'info', text: 'Report copied. Paste it in a message or a note.' })
    } catch (error) {
      setText(report)
      setMessage({ kind: 'error', text: `The browser did not copy it (${exactError(error)}). Select the text below and copy it.` })
      setTimeout(() => box.current?.select(), 50)
    }
  }

  async function share() {
    if (typeof navigator.share !== 'function') {
      setMessage({ kind: 'error', text: 'Unsupported: this browser has no share sheet. Use "Copy report".' })
      return
    }
    try {
      await navigator.share({ title: 'Camera Lab report', text: currentReport() })
      setMessage(null)
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      setMessage({ kind: 'error', text: `${exactError(error)}. Use "Copy report".` })
    }
  }

  const status = (context: DisplayContext, id: (typeof TEST_DEFS)[number]['id']): TestStatus => lab.results[context][id]?.status ?? 'not-tested'

  return (
    <>
      <Step n="13.1" title="Send the report">
        <p className="muted">
          The report has measurements, errors and your answers. It has no photos, image data, face points, camera IDs or location. Safari and the Home Screen app can keep separate
          results, so send one report from each.
        </p>
        <Actions>
          <Button variant="primary" onClick={() => void copy()}>
            Copy report
          </Button>
          <Button onClick={() => void share()}>Share report</Button>
          <Button onClick={() => setText(text === null ? currentReport() : null)}>{text === null ? 'Show report' : 'Hide report'}</Button>
        </Actions>
        {message && <Note kind={message.kind}>{message.text}</Note>}
        {text !== null && (
          <label className="field">
            Report text
            <textarea ref={box} readOnly rows={12} value={text} />
          </label>
        )}
      </Step>
      <Step n="13.2" title="Results">
        <div className="scroll-x">
          <table>
            <thead>
              <tr>
                <th>Test</th>
                <th>{NAMES[lab.context]} (now)</th>
                <th>{NAMES[other]}</th>
              </tr>
            </thead>
            <tbody>
              {TEST_DEFS.map((t) => (
                <tr key={t.id}>
                  <td className="wrap">
                    {t.title}
                    {t.priority === 'secondary' && <span className="muted"> (secondary)</span>}
                  </td>
                  <td>
                    <StatusBadge status={status(lab.context, t.id)} />
                  </td>
                  <td>
                    <StatusBadge status={status(other, t.id)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {confirmClear && <Note kind="warn">This deletes all {NAMES[lab.context]} results, but not the environment, the offline check and the cold-launch counter.</Note>}
        <Actions>
          {confirmClear ? (
            <>
              <Button
                variant="danger"
                onClick={() => {
                  clearContextResults()
                  setConfirmClear(false)
                }}
              >
                Yes, delete these results
              </Button>
              <Button onClick={() => setConfirmClear(false)}>Keep them</Button>
            </>
          ) : (
            <Button variant="danger" disabled={lab.busy.length > 0} onClick={() => setConfirmClear(true)}>
              Delete {NAMES[lab.context]} results
            </Button>
          )}
        </Actions>
      </Step>
    </>
  )
}
