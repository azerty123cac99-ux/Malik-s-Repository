import { useState, type ReactNode } from 'react'
import { useLab } from '../diagnostics/store'
import { CameraPanel } from './CameraPanel'
import { CameraStage } from './CameraStage'
import { CapturePanel } from './CapturePanel'
import { DetectionPanel } from './DetectionPanel'
import { EnvironmentPanel } from './EnvironmentPanel'
import { ExportPanel } from './ExportPanel'
import { ExposurePanel } from './ExposurePanel'
import { FacePosePanel } from './FacePosePanel'
import { LoadPanel } from './LoadPanel'
import { OfflinePanel } from './OfflinePanel'
import { OrientationPanel } from './OrientationPanel'
import { QualityPanel } from './QualityPanel'
import { ReportPanel } from './ReportPanel'
import { SensorsPanel } from './SensorsPanel'

const PANELS: ReadonlyArray<{ title: string; body: ReactNode }> = [
  { title: '1. Environment', body: <EnvironmentPanel /> },
  { title: '2. Camera reliability', body: <CameraPanel /> },
  { title: '3. Capture comparison', body: <CapturePanel /> },
  { title: '4. Photo quality, five scenes', body: <QualityPanel /> },
  { title: '5. Export', body: <ExportPanel /> },
  { title: '6. Exposure and camera controls', body: <ExposurePanel /> },
  { title: '7. Object detection', body: <DetectionPanel /> },
  { title: '8. Orientation sensors', body: <SensorsPanel /> },
  { title: '9. Main workload, 5 minutes', body: <LoadPanel /> },
  { title: '10. Image orientation, front camera', body: <OrientationPanel /> },
  { title: '11. Offline and privacy', body: <OfflinePanel /> },
  { title: '12. Face and pose (optional)', body: <FacePosePanel /> },
  { title: '13. Report', body: <ReportPanel /> },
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
