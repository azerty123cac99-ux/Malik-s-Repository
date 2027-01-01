import { useState } from 'react'
import { cameraService } from '../camera/cameraService'
import { round } from '../diagnostics/stats'
import { beginBusy, recordTest, useLab, useTest } from '../diagnostics/store'
import { EXPOSURE_CONFIG as C } from '../exposure/config'
import { planControls, readBackMatches, type ControlPlan } from '../exposure/controls'
import { exposureService } from '../exposure/exposureService'
import { photoComparison } from '../exposure/photoCompare'
import { exactError } from '../shared/errors'
import type { MeasurementRow, Scalar } from '../shared/types'
import './exposure.css'
import { Actions, Button, Note, OwnerQuestion, Step, TestLine, Values } from './kit'
import { useCamera, useSnapshot } from './services'

export function ExposurePanel() {
  return (
    <>
      <LiveAnalysis />
      <PhotoComparison />
      <CameraControls />
    </>
  )
}

function Histogram({ bins }: { bins: number[] }) {
  const top = Math.max(1, ...bins)
  const binSize = 256 / bins.length
  return (
    <div>
      <svg className="histogram" viewBox={`0 0 ${bins.length} 100`} preserveAspectRatio="none" role="img" aria-label="Luminance histogram, dark on the left, bright on the right">
        {bins.map((n, i) => {
          const height = (n / top) * 100
          const edge = (i + 1) * binSize <= C.nearBlackMax + 1 || i * binSize >= C.nearWhiteMin - binSize
          return <rect key={i} className={edge ? 'edge' : undefined} x={i} y={100 - height} width={0.9} height={height} />
        })}
      </svg>
      <div className="axis muted">
        <span>0 dark</span>
        <span>255 bright</span>
      </div>
    </div>
  )
}

const QUESTION = 'Point the camera at a dark place, then at a bright place. Did the mean value go down and up?'

function LiveAnalysis() {
  const camera = useCamera()
  const s = useSnapshot(exposureService)
  const live = camera.status === 'live'
  const busy = useLab().busy.length > 0
  return (
    <Step n="6.1" title="Live image analysis">
      <TestLine id="exposure-live" />
      <p className="muted">
        This is image analysis, not AI. The values come from processed 8-bit video, not from raw sensor data. The final photo can have a different exposure. Very small
        bright points can disappear in the small copy of the frame.
      </p>
      <Actions>
        {s.running ? (
          <Button disabled={busy} onClick={() => exposureService.stop()}>Stop analysis</Button>
        ) : (
          <Button variant="primary" disabled={!live || busy} onClick={() => exposureService.start(() => cameraService.getVideo())}>
            Start analysis
          </Button>
        )}
        <Button aria-pressed={s.overlay} disabled={!s.running} onClick={() => exposureService.setOverlay(!s.overlay)}>
          {s.overlay ? 'Hide clipped highlights' : 'Show clipped highlights'}
        </Button>
      </Actions>
      {!live && <Note>Start the rear camera in part 2 first.</Note>}
      {s.error && <Note kind="error">{s.error}</Note>}
      {s.notes.map((n) => (
        <Note kind="warn" key={n}>
          {n}
        </Note>
      ))}
      {s.stats && (
        <>
          <Histogram bins={s.stats.histogram} />
          <Values
            rows={[
              ['Mean luminance (0-255)', round(s.stats.mean)],
              [`Near black (${C.nearBlackMax} or less)`, `${round(s.stats.nearBlackPct)} %`],
              [`Near white (${C.nearWhiteMin} or more)`, `${round(s.stats.nearWhitePct)} %`],
              ['Clipped in one colour or more', `${round(s.stats.clippedPct)} %`],
              ['Image size for analysis', `${s.stats.width} x ${s.stats.height}`],
              ['Analysis time', `${round(s.analysisMs)} ms`],
              ['Runs in', s.host === 'worker' ? 'Worker' : 'Main thread'],
            ]}
          />
          <OwnerQuestion
            testId="exposure-live"
            question={QUESTION}
            onAnswer={(answer) =>
              recordTest('exposure-live', {
                status: answer === 'Yes' ? 'pass' : 'fail',
                measurements: {
                  host: s.host,
                  analysisMs: round(s.analysisMs),
                  lastMean: round(s.stats?.mean ?? null),
                  lastNearBlackPct: round(s.stats?.nearBlackPct ?? null),
                  lastNearWhitePct: round(s.stats?.nearWhitePct ?? null),
                  lastClippedPct: round(s.stats?.clippedPct ?? null),
                  thresholds: `black<=${C.nearBlackMax}, white>=${C.nearWhiteMin}, clipped>=${C.clippedChannelMin}`,
                },
                errors: s.notes,
              })
            }
          />
        </>
      )}
    </Step>
  )
}

const signed = (v: Scalar | undefined) => (typeof v === 'number' ? (v > 0 ? `+${v}` : String(v)) : 'No live frame')

function PhotoComparison() {
  const { last, error } = useSnapshot(photoComparison)
  const saved = useTest('exposure-photo').measurements.comparisons
  const rows: MeasurementRow[] = Array.isArray(saved) ? saved : []
  return (
    <Step n="6.2" title="Photo compared with the live frame">
      <TestLine id="exposure-photo" />
      <p className="muted">
        Each capture in parts 3 and 4 is analysed automatically, on a small copy. "Change" is photo minus live frame. For method C, the live frame is the last one before the
        iPhone camera opened, so start the camera first. Do not move the phone.
      </p>
      {error && <Note kind="error">{error}</Note>}
      {rows.length === 0 ? (
        <Note>Not tested. Capture a photo in part 3 or 4.</Note>
      ) : (
        <div className="scroll-x">
          <table>
            <thead>
              <tr>
                <th>Method</th>
                <th>Live mean</th>
                <th>Photo mean</th>
                <th>Change</th>
                <th>Clipped, live %</th>
                <th>Clipped, photo %</th>
                <th>Frame age, s</th>
              </tr>
            </thead>
            <tbody>
              {rows
                .map((r, i) => (
                  <tr key={i}>
                    <td>
                      {String(r.method)}
                      {r.variant ? ` (${String(r.variant)})` : ''}
                    </td>
                    <td>{r.liveMean ?? '-'}</td>
                    <td>{r.photoMean ?? '-'}</td>
                    <td>{signed(r.meanChange)}</td>
                    <td>{r.liveClippedPct ?? '-'}</td>
                    <td>{r.photoClippedPct ?? '-'}</td>
                    <td>{r.liveFrameAgeSeconds ?? '-'}</td>
                  </tr>
                ))
                .reverse()}
            </tbody>
          </table>
        </div>
      )}
      {last && last.liveMean === null && <Note kind="warn">The last photo had no live frame for the comparison.</Note>}
    </Step>
  )
}

interface ControlOutcome {
  plan: ControlPlan
  result: 'Works' | 'No effect' | 'Error' | 'Unsupported' | 'Only one value'
  detail: string
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`No answer in ${ms / 1000} s`)), ms)
    }),
  ]).finally(() => clearTimeout(timer))
}

function CameraControls() {
  const camera = useCamera()
  const [running, setRunning] = useState(false)
  const busy = useLab().busy.length > 0
  const [outcomes, setOutcomes] = useState<ControlOutcome[]>([])
  const [message, setMessage] = useState<string | null>(null)

  async function run() {
    const track = cameraService.getTrack()
    if (!track) return
    setOutcomes([])
    setMessage(null)
    if (typeof track.getCapabilities !== 'function') {
      setMessage('Unsupported: getCapabilities is not available.')
      recordTest('camera-controls', { status: 'unsupported', errors: ['getCapabilities is not available'] })
      return
    }
    const release = beginBusy('camera controls')
    setRunning(true)
    // applyConstraints replaces the old constraints, so the stream size must be sent again each time.
    const base = track.getConstraints()
    const results: ControlOutcome[] = []
    const errors: string[] = []
    const read = (name: string) => (track.getSettings() as Record<string, unknown>)[name]
    const apply = async (name: string, value: unknown) => {
      await withTimeout(track.applyConstraints({ ...base, advanced: [{ [name]: value } as MediaTrackConstraintSet] }), 5000)
      await wait(700)
    }
    try {
      const size = () => `${track.getSettings().width ?? '?'} x ${track.getSettings().height ?? '?'}`
      const sizeBefore = size()
      for (const plan of planControls(track.getCapabilities(), track.getSettings())) {
        if (plan.capability === null) results.push({ plan, result: 'Unsupported', detail: 'The browser does not expose it' })
        else if (plan.targets.length === 0) results.push({ plan, result: 'Only one value', detail: plan.capability })
        else {
          const details: string[] = []
          let result: ControlOutcome['result'] = 'Works'
          for (const target of plan.targets) {
            try {
              await apply(plan.name, target)
              const back = read(plan.name)
              details.push(`asked ${String(target)}, read ${back === undefined ? 'nothing' : String(back)}`)
              if (!readBackMatches(target, back, plan.tolerance) && result === 'Works') result = 'No effect'
            } catch (error) {
              result = 'Error'
              details.push(`asked ${String(target)}: ${exactError(error)}`)
              errors.push(`${plan.name}: ${exactError(error)}`)
            }
          }
          const original = plan.current ?? (plan.name === 'torch' ? false : null)
          if (original !== null) {
            try {
              await apply(plan.name, original)
            } catch (error) {
              errors.push(`${plan.name}, back to the start value: ${exactError(error)}`)
            }
          }
          results.push({ plan, result, detail: details.join('; ') })
        }
        setOutcomes([...results])
      }
      const tested = results.filter((r) => r.result !== 'Unsupported' && r.result !== 'Only one value')
      const sizeAfter = size()
      if (sizeAfter !== sizeBefore) errors.push(`The stream size changed from ${sizeBefore} to ${sizeAfter}`)
      recordTest('camera-controls', {
        status: tested.length === 0 ? 'unsupported' : tested.every((r) => r.result === 'Works') ? 'pass' : 'fail',
        measurements: {
          camera: camera.request?.facing ?? null,
          controls: results.map((r) => ({ control: r.plan.name, exposed: r.plan.capability ?? 'Unsupported', start: r.plan.current, result: r.result, detail: r.detail })),
        },
        errors,
      })
    } catch (error) {
      setMessage(exactError(error))
      recordTest('camera-controls', { status: 'fail', errors: [exactError(error)] })
    } finally {
      // Also removes a torch or zoom that stayed on after an error.
      await withTimeout(track.applyConstraints(base), 5000).catch(() => undefined)
      setRunning(false)
      release()
    }
  }

  return (
    <Step n="6.3" title="Camera controls">
      <TestLine id="camera-controls" />
      <p className="muted">
        The app asks the camera which controls it exposes: exposure, white balance, focus, zoom and torch. It changes each one, reads the value back, and restores it. The light
        can turn on for a moment.
      </p>
      <Actions>
        <Button variant="primary" disabled={camera.status !== 'live' || busy} onClick={() => void run()}>
          {running ? 'Testing...' : 'Test camera controls'}
        </Button>
      </Actions>
      {camera.status !== 'live' && <Note>Start the rear camera in part 2 first.</Note>}
      {message && <Note kind="warn">{message}</Note>}
      {outcomes.length > 0 && (
        <>
          <Values rows={outcomes.map((o) => [o.plan.name, o.result === 'Unsupported' ? 'Unsupported' : `${o.result}. ${o.plan.capability ?? ''} (${o.detail})`] as const)} />
          <p className="muted">"Works" means only that the browser reported the new value.</p>
          <OwnerQuestion testId="camera-controls" question="Did you see the zoom change, or the light turn on?" options={['Zoom only', 'Light only', 'Both', 'None']} disabled={running} />
        </>
      )}
    </Step>
  )
}
