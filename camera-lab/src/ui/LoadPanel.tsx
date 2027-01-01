import { useRef, useState } from 'react'
import { cameraService } from '../camera/cameraService'
import { detectionService } from '../detection/detectionService'
import { periodRows, referenceText, slowdownPercent, type PeriodStats } from '../detection/periods'
import { runTimedTest } from '../detection/runTimedTest'
import { timedTestStatus, type TimedProgress } from '../detection/timedTest'
import { round } from '../diagnostics/stats'
import { beginBusy, recordTest, useLab } from '../diagnostics/store'
import { exposureService } from '../exposure/exposureService'
import { sensorService } from '../sensors/sensorService'
import { exactError } from '../shared/errors'
import type { DetectionDelegate } from '../shared/types'
import { Actions, Button, Choice, Note, OwnerQuestion, Step, TestLine, Values } from './kit'
import { useCamera } from './services'

const DURATION_MS = 5 * 60_000
/** Sensors or analysis without any new value for this time stop the test. */
const SILENCE_MS = 5000

export function LoadPanel() {
  const camera = useCamera()
  const [delegate, setDelegate] = useState<DetectionDelegate>('GPU')
  const [progress, setProgress] = useState<TimedProgress | null>(null)
  const [periods, setPeriods] = useState<readonly PeriodStats[]>([])
  const [message, setMessage] = useState<{ kind: 'info' | 'error'; text: string } | null>(null)
  const [stage, setStage] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)
  const running = stage !== null
  const busy = useLab().busy.length > 0

  async function run() {
    // First, without any wait before it: iOS shows the sensor question only directly after a tap.
    const sensorsReady = sensorService.start()
    const release = beginBusy('main workload')
    const controller = new AbortController()
    abort.current = controller
    setMessage(null)
    setPeriods([])
    setProgress(null)
    setStage('Starting the sensors')
    const count = { exposure: 0, sensor: 0 }
    const last = { exposure: performance.now(), sensor: performance.now() }
    const offs: Array<() => void> = []
    try {
      await sensorsReady
      const sensorError = sensorService.getSnapshot().error
      if (sensorError) throw new Error(`Sensors: ${sensorError}`)
      setStage('Starting the rear camera')
      const live = camera.status === 'live' && camera.request?.facing === 'rear' ? camera : await cameraService.start({ facing: 'rear', profile: 'standard' })
      if (live.status !== 'live') throw new Error(`Camera: ${live.error?.exact ?? live.status}`)
      setStage('Loading the object model')
      const loaded = await detectionService.load('object', delegate)
      if (loaded.status === 'error' || loaded.activeDelegate === null) throw new Error(`Detection: ${loaded.error ?? loaded.status}`)
      const video = cameraService.getVideo()
      if (!video) throw new Error('The preview is not available')
      if (controller.signal.aborted) throw new Error('Cancelled by the owner')

      exposureService.start(() => cameraService.getVideo())
      offs.push(
        exposureService.onSample(() => {
          count.exposure++
          last.exposure = performance.now()
        }),
        sensorService.onSample(() => {
          count.sensor++
          last.sensor = performance.now()
        }),
      )
      last.exposure = last.sensor = performance.now()
      detectionService.run(video)
      setStage('Running')
      const result = await runTimedTest({
        durationMs: DURATION_MS,
        signal: controller.signal,
        onProgress: (p) => {
          setProgress(p)
          setPeriods(p.periods)
        },
        getCounters: () => ({ exposureAnalyses: count.exposure, sensorEvents: count.sensor }),
        getFault: () => {
          const now = performance.now()
          if (now - last.exposure > SILENCE_MS) return `No exposure analysis for ${SILENCE_MS / 1000} seconds`
          if (now - last.sensor > SILENCE_MS) return `No sensor data for ${SILENCE_MS / 1000} seconds`
          return null
        },
      })
      setPeriods(result.periods)
      const d = detectionService.getSnapshot()
      recordTest('load-5min', {
        status: timedTestStatus(result),
        measurements: {
          valid: result.valid,
          invalidReason: result.invalidReason,
          detectionHost: d.host,
          detectionProcessor: d.activeDelegate,
          exposureHost: exposureService.getSnapshot().host,
          streamProfile: cameraService.getSnapshot().request?.profile ?? null,
          wakeLock: result.wakeLock,
          detectionsPerSecond: result.total?.perSecond ?? null,
          medianMs: result.total?.medianMs ?? null,
          p95Ms: result.total?.p95Ms ?? null,
          dropped: result.total?.dropped ?? null,
          notes: [...d.notes, ...exposureService.getSnapshot().notes].join(' ') || null,
          slowdownPercent: slowdownPercent(result.periods),
          periods: periodRows(result.periods),
        },
        errors: result.invalidReason === null ? [] : [result.invalidReason],
      })
      setMessage(
        result.valid
          ? { kind: 'info', text: `Finished. Detection is ${referenceText(result.total?.perSecond ?? null)}.` }
          : { kind: 'error', text: result.fault ? `The test failed: ${result.invalidReason}` : `This test is not valid: ${result.invalidReason}` },
      )
    } catch (error) {
      const exact = exactError(error)
      const cancelled = controller.signal.aborted
      recordTest('load-5min', { status: cancelled ? 'not-tested' : 'fail', measurements: { valid: false, invalidReason: exact, periods: [] }, errors: [exact] })
      setMessage({ kind: 'error', text: exact })
    } finally {
      for (const off of offs) off()
      // After a worker crash, a fallback can still be loading. It must not start again by itself.
      if (detectionService.getSnapshot().status === 'loading') void detectionService.close()
      else detectionService.pause()
      exposureService.stop()
      setStage(null)
      abort.current = null
      release()
    }
  }

  const left = progress ? Math.max(0, Math.ceil((progress.durationMs - progress.elapsedMs) / 1000)) : null
  return (
    <Step n="9.1" title="Detection, exposure and sensors together">
      <TestLine id="load-5min" />
      <p className="muted">
        This is the realistic work for the phone. It takes 5 minutes. Point the rear camera at a normal scene. Do not lock the phone and do not leave the app, or the test is not
        valid. "Pass" means that the test ran to the end, not that it was fast enough.
      </p>
      <Choice
        label="Processor for detection"
        value={delegate}
        disabled={running}
        options={[
          { value: 'GPU', label: 'GPU' },
          { value: 'CPU', label: 'CPU' },
        ]}
        onChange={setDelegate}
      />
      <Actions>
        {running ? (
          <Button variant="danger" onClick={() => abort.current?.abort()}>
            Cancel
          </Button>
        ) : (
          <Button variant="primary" disabled={busy} onClick={() => void run()}>
            Start 5-minute test
          </Button>
        )}
      </Actions>
      {stage && (
        <Values
          rows={[
            ['Now', stage === 'Running' && progress?.phase === 'warm-up' ? 'Warm-up, not measured' : stage],
            ['Time left', left === null ? null : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`],
          ]}
        />
      )}
      {progress && running && <progress max={progress.durationMs} value={progress.elapsedMs} aria-label="Test progress" />}
      {message && <Note kind={message.kind}>{message.text}</Note>}
      {periods.length > 0 && (
        <>
          <div className="scroll-x">
            <table>
              <thead>
                <tr>
                  <th>Period</th>
                  <th>Seconds</th>
                  <th>Detections/s</th>
                  <th>Median ms</th>
                  <th>p95 ms</th>
                  <th>Dropped</th>
                  <th>Analyses/s</th>
                  <th>Sensor/s</th>
                </tr>
              </thead>
              <tbody>
                {periods.map((p) => (
                  <tr key={p.period}>
                    <td>{p.period}</td>
                    <td>{p.seconds}</td>
                    <td>{p.perSecond ?? '-'}</td>
                    <td>{p.medianMs ?? '-'}</td>
                    <td>{p.p95Ms ?? '-'}</td>
                    <td>{p.dropped}</td>
                    <td>{round((p.extra.exposureAnalyses ?? 0) / p.seconds) ?? '-'}</td>
                    <td>{round((p.extra.sensorEvents ?? 0) / p.seconds) ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!running && <OwnerQuestion testId="load-5min" question="How hot is the phone after the test?" options={['Normal', 'Warm', 'Hot']} />}
        </>
      )}
    </Step>
  )
}
