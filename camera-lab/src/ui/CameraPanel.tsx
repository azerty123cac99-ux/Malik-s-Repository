import { useEffect, useRef, useState } from 'react'
import { cameraService } from '../camera/cameraService'
import { COLD_LAUNCH_TARGET, parseColdLaunches, summariseColdLaunches } from '../camera/coldLaunch'
import { runCycles, type CycleResult } from '../camera/cycles'
import { openCamera } from '../camera/openCamera'
import { chosenProfile } from '../camera/previewSettings'
import { returnCheck } from '../camera/returnCheck'
import { sizeText } from '../camera/trackInfo'
import { median, round } from '../diagnostics/stats'
import { getLabState, recordTest, useLab, useTest } from '../diagnostics/store'
import { exactError } from '../shared/errors'
import { readJson, writeJson } from '../shared/safeStorage'
import { STREAM_PROFILES, type CameraDevice } from '../shared/types'
import { CameraButtons, ProfileChoice } from './CameraControls'
import { runBusy, useIsBusy, useTrackInfo } from './cameraHooks'
import { Actions, Button, Choice, Note, OwnerQuestion, Step, TestLine, Values } from './kit'
import { useCamera, useSnapshot } from './services'

export function CameraPanel() {
  return (
    <>
      <OpenStep />
      <CyclesStep />
      <BackgroundStep />
      <ColdLaunchStep />
    </>
  )
}

function OpenStep() {
  const camera = useCamera()
  const info = useTrackInfo()
  const requested = camera.request ? STREAM_PROFILES[camera.request.profile] : null
  return (
    <Step n="2.1" title="Open the rear camera">
      <p>Open the camera in both profiles. Look at the preview at the top of the page.</p>
      <ProfileChoice />
      <CameraButtons facing="rear" />
      <TestLine id="camera-rear" />
      <CameraList />
      <Values
        rows={[
          ['Requested size', sizeText(requested?.width, requested?.height)],
          ['Video size', sizeText(info?.videoWidth, info?.videoHeight)],
          ['Time to first frame (with the permission question, if shown)', camera.startMs === null ? null : `${camera.startMs} ms`],
          ['Track state', info ? `${info.readyState}${info.muted ? ', muted' : ''}` : null],
          ['Frame rate', info?.settings.frameRate],
          ['Facing mode', info?.settings.facingMode],
        ]}
      />
      {info && (
        <details>
          <summary>All track settings and capabilities</summary>
          <h4>Settings</h4>
          <Values rows={Object.entries(info.settings)} />
          <h4>Capabilities</h4>
          {info.capabilities ? <Values rows={Object.entries(info.capabilities)} /> : <p>Unsupported: getCapabilities is missing.</p>}
        </details>
      )}
    </Step>
  )
}

function CameraList() {
  const camera = useCamera()
  const busy = useIsBusy()
  const profile = useSnapshot(chosenProfile)
  const [devices, setDevices] = useState<CameraDevice[]>([])
  const [error, setError] = useState<string | null>(null)
  const live = camera.status === 'live'

  // Names are available only after the permission.
  useEffect(() => {
    if (!live) return
    let current = true
    cameraService.listCameras().then(
      (list) => current && (setDevices(list), setError(null)),
      (e: unknown) => current && setError(exactError(e)),
    )
    return () => {
      current = false
    }
  }, [live])

  if (error) return <Note kind="error">Camera list: {error}</Note>
  if (devices.length === 0) return <p className="muted">The list of cameras appears after the camera opens.</p>
  return (
    <Choice
      label={`Cameras that the browser shows: ${devices.length}. Tap one to try it.`}
      value={camera.request?.deviceId ?? null}
      disabled={busy}
      options={devices.map((d) => ({ value: d.deviceId, label: d.label }))}
      onChange={(deviceId) => void openCamera({ facing: camera.request?.facing ?? 'rear', profile, deviceId })}
    />
  )
}

const CYCLES = 10

function CyclesStep() {
  const busy = useIsBusy()
  const profile = useSnapshot(chosenProfile)
  const [results, setResults] = useState<CycleResult[]>([])
  const [running, setRunning] = useState(false)
  const cancel = useRef(false)

  async function run() {
    cancel.current = false
    setResults([])
    setRunning(true)
    let wentAway = false
    const onHide = () => {
      if (document.visibilityState !== 'hidden') return
      wentAway = true
      cancel.current = true
    }
    document.addEventListener('visibilitychange', onHide)
    try {
      const done = await runBusy('camera-cycles', async () => {
        // Not measured: a permission question must not count as a slow or failed cycle.
        await cameraService.start({ facing: 'rear', profile })
        await cameraService.stop()
        return runCycles({
          count: CYCLES,
          timeoutMs: 12_000,
          start: () => cameraService.start({ facing: 'rear', profile }),
          stop: () => cameraService.stop(),
          pause: () => new Promise((r) => setTimeout(r, 300)),
          cancelled: () => cancel.current,
          onResult: (r) => setResults((old) => [...old, r]),
        })
      })
      const times = done.flatMap((r) => (r.startMs === null ? [] : [r.startMs]))
      const good = done.filter((r) => r.ok).length
      const complete = done.length === CYCLES
      recordTest('camera-cycles', {
        // A failure counts even if the test ended early. A short test without a failure proves nothing.
        status: good < done.length ? 'fail' : complete ? 'pass' : 'not-tested',
        errors: [
          ...done.flatMap((r) => (r.error ? [`Cycle ${r.cycle}: ${r.error}`] : [])),
          ...(complete ? [] : [wentAway ? 'The app went to the background. Do the test again.' : 'The owner stopped the test.']),
        ],
        measurements: { Profile: STREAM_PROFILES[profile].label, Cycles: done.length, Successful: good, 'Median start ms': round(median(times)), 'Slowest start ms': times.length ? Math.max(...times) : null, 'Each cycle': done.map((r) => ({ ...r })) },
      })
    } finally {
      document.removeEventListener('visibilitychange', onHide)
      setRunning(false)
    }
  }

  const times = results.flatMap((r) => (r.startMs === null ? [] : [r.startMs]))
  return (
    <Step n="2.2" title="10 stop/start cycles">
      <p>The app opens and closes the rear camera {CYCLES} times. It opens once before that, and this start is not measured. Keep the app open.</p>
      <Actions>
        <Button variant="primary" disabled={busy} onClick={() => void run()}>
          Start 10 cycles
        </Button>
        <Button disabled={!running} onClick={() => (cancel.current = true)}>
          Stop the test
        </Button>
      </Actions>
      {(running || results.length > 0) && (
        <>
          <progress max={CYCLES} value={results.length} aria-label="Cycles done" />
          <Values
            rows={[
              ['Successful', `${results.filter((r) => r.ok).length} of ${results.length}`],
              ['Median start time', times.length ? `${round(median(times))} ms` : null],
              ...results.map((r) => [`Cycle ${r.cycle}`, r.ok ? `${r.startMs} ms` : r.error] as const),
            ]}
          />
        </>
      )}
      <TestLine id="camera-cycles" />
    </Step>
  )
}

const BACKGROUND_QUESTION = 'Did the picture move again after you came back?'

function BackgroundStep() {
  const camera = useCamera()
  const check = useSnapshot(returnCheck)
  const record = useTest('camera-background')

  useEffect(
    () =>
      returnCheck.subscribe(() => {
        const r = returnCheck.getSnapshot()
        if (!r) return
        recordTest('camera-background', {
          status: r.ok ? 'pass' : 'fail',
          errors: r.ok ? [] : [`The camera did not continue after the return (track ${r.trackState}, muted: ${r.trackMuted}, new frames: ${r.framesAdvance})`],
          answers: { [BACKGROUND_QUESTION]: 'Not answered' },
          measurements: { 'Time away ms': r.hiddenMs, 'Track state': r.trackState, 'Track muted': r.trackMuted, 'New frames': r.framesAdvance, Camera: cameraService.getSnapshot().request?.facing ?? null },
        })
      }),
    [],
  )

  return (
    <Step n="2.3" title="Return from the background">
      <p>Open the camera. Go to the Home Screen for 10 seconds. Then come back. Wait 3 seconds. The app checks the camera itself.</p>
      {check && (
        <Values
          rows={[
            ['Time away', `${Math.round(check.hiddenMs / 1000)} s`],
            ['Track after the return', `${check.trackState}${check.trackMuted ? ', muted' : ''}`],
            ['New video frames', check.framesAdvance],
          ]}
        />
      )}
      {camera.needsRestart && <Note kind="warn">The camera needs a restart. Press "Restart camera" under the preview.</Note>}
      {record.updatedAt && (
        <OwnerQuestion
          testId="camera-background"
          question={BACKGROUND_QUESTION}
          onAnswer={(answer) => {
            const measuredOk = record.measurements['New frames'] === true && record.measurements['Track muted'] === false
            recordTest('camera-background', { status: answer === 'Yes' && measuredOk ? 'pass' : 'fail' })
          }}
        />
      )}
      <TestLine id="camera-background" />
    </Step>
  )
}

const COLD_KEY = 'camera-lab.cold-launch.v1'

function ColdLaunchStep() {
  const { context } = useLab()
  const [all, setAll] = useState(() => parseColdLaunches(readJson(COLD_KEY)))
  const launches = all[context]
  const { opened, failed } = summariseColdLaunches(launches)

  function save(next: string) {
    const value = { ...all, [getLabState().context]: next }
    setAll(value)
    const saved = writeJson(COLD_KEY, value)
    const s = summariseColdLaunches(next)
    recordTest('cold-launch', {
      status: s.status,
      errors: saved ? [] : ['The browser refused to save the counter'],
      measurements: { Opened: s.opened, Failed: s.failed, 'Launches needed': COLD_LAUNCH_TARGET },
    })
  }

  return (
    <Step n="2.4" title="Cold-launch counter">
      <p>
        Close the app fully, open it, start the camera, and press one button below. Do this {COLD_LAUNCH_TARGET} times. {context === 'standalone' ? 'This counter is for the Home Screen app.' : 'This counter is for the browser tab.'}
      </p>
      <Values
        rows={[
          ['Camera opened', opened],
          ['Camera failed', failed],
        ]}
      />
      <Actions>
        <Button variant="primary" onClick={() => save(`${launches}o`)}>
          Camera opened
        </Button>
        <Button variant="danger" onClick={() => save(`${launches}f`)}>
          Camera failed
        </Button>
        <Button disabled={launches === ''} onClick={() => save(launches.slice(0, -1))}>
          Undo last
        </Button>
      </Actions>
      <TestLine id="cold-launch" />
    </Step>
  )
}
