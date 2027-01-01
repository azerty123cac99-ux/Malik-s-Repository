import { useState, type ReactNode } from 'react'
import { useLab } from '../diagnostics/store'
import { CameraPanel } from './CameraPanel'
import { CameraStage } from './CameraStage'
import { CapturePanel } from './CapturePanel'
import { DetectionPanel } from './DetectionPanel'
import { EnvironmentPanel } from './EnvironmentPanel'
import { ExportPanel } from './ExportPanel'
import { OfflinePanel } from './OfflinePanel'
import { OrientationPanel } from './OrientationPanel'
import { ReportPanel } from './ReportPanel'

const PANELS: ReadonlyArray<{ title: string; body: ReactNode }> = [
  { title: '1. Environment', body: <EnvironmentPanel /> },
  { title: '2. Camera', body: <CameraPanel /> },
  { title: '3. Orientation and mirror', body: <OrientationPanel /> },
  { title: '4. Capture comparison', body: <CapturePanel /> },
  { title: '5. Export', body: <ExportPanel /> },
  { title: '6. On-device detection', body: <DetectionPanel /> },
  { title: '7. Offline and privacy', body: <OfflinePanel /> },
  { title: '8. Report', body: <ReportPanel /> },
]

/**
 * One page, no router. Nothing here may change the URL, the hash or the history.
 * Panels stay mounted when closed (hidden), so that a running test does not stop.
 * The camera stage is outside the panels and is never hidden.
 */
export function App() {
  const lab = useLab()
  const [open, setOpen] = useState(0)
  return (
    <main className="app">
      <header className="app-head">
        <h1>Camera Lab</h1>
        <span className="muted">
          {lab.context === 'standalone' ? 'Home Screen app' : 'Browser tab'} · {__APP_VERSION__}
        </span>
      </header>
      {!lab.saved && <p className="note note-warn">This browser refused to save results. Share the report before you close the app.</p>}
      <CameraStage />
      {PANELS.map(({ title, body }, index) => (
        <section className="panel" key={title}>
          <button type="button" className="panel-head" aria-expanded={open === index} onClick={() => setOpen(open === index ? -1 : index)}>
            <span>{title}</span>
            <span aria-hidden="true">{open === index ? '−' : '+'}</span>
          </button>
          <div className="panel-body" hidden={open !== index}>
            {body}
          </div>
        </section>
      ))}
    </main>
  )
}
