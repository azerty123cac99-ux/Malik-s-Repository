import { useState } from 'react'
import { round } from '../diagnostics/stats'
import { beginBusy, recordTest, useLab } from '../diagnostics/store'
import type { TestId } from '../diagnostics/tests'
import { SENSOR_CONFIG as C } from '../sensors/config'
import type { Posture } from '../sensors/math'
import { calibrated, RepeatTest, sensorService, type SensorSnapshot, type StillResult } from '../sensors/sensorService'
import { exactError } from '../shared/errors'
import { Actions, Button, Note, OwnerQuestion, Step, TestLine, Values } from './kit'
import { useSnapshot } from './services'

const TESTS: Record<Posture, { id: TestId; n: string; title: string; how: string; a: string; b: string }> = {
  portrait: { id: 'sensors-portrait', n: '8.2', title: 'Portrait', how: 'Hold the phone upright, or put it against a wall.', a: 'Roll', b: 'Pitch' },
  landscape: {
    id: 'sensors-landscape',
    n: '8.3',
    title: 'Landscape',
    how: 'Turn the phone to its side. The page must turn too, so turn the rotation lock off.',
    a: 'Roll',
    b: 'Pitch',
  },
  down: {
    id: 'sensors-down',
    n: '8.4',
    title: 'Pointed down at a table',
    how: 'Hold the phone flat above a table, with the screen up. Roll has no meaning here, so the app shows the tilt from flat.',
    a: 'Tilt left/right',
    b: 'Tilt front/back',
  },
}
const SENSOR_ERROR: Partial<Record<SensorSnapshot['status'], 'fail' | 'unsupported'>> = { unsupported: 'unsupported', 'no-data': 'fail', denied: 'fail', error: 'fail' }
const degrees = (v: number | undefined) => (v === undefined ? null : `${round(v)?.toFixed(1)}°`)

export function SensorsPanel() {
  const s = useSnapshot(sensorService)
  const level = calibrated(s)
  const busy = useLab().busy.length > 0
  const names = s.posture ? TESTS[s.posture] : null
  const on = s.status === 'live' || s.status === 'waiting' || s.status === 'asking'
  return (
    <>
      <Step n="8.1" title="Live values">
        <p className="muted">Roll: clockwise is positive. Pitch: 0 is the horizon, and camera up is positive.</p>
        <Actions>
          {on ? (
            <Button disabled={busy} onClick={() => sensorService.stop()}>Stop sensors</Button>
          ) : (
            <Button variant="primary" onClick={() => void sensorService.start()}>
              Start sensors
            </Button>
          )}
          <Button disabled={s.status !== 'live'} onClick={() => sensorService.setLevel()}>
            Set as level
          </Button>
          <Button disabled={Object.keys(s.level).length === 0} onClick={() => sensorService.clearLevel()}>
            Clear level
          </Button>
        </Actions>
        {s.status === 'waiting' && <Note>Waiting for sensor data.</Note>}
        {s.error && (
          <Note kind="error">
            {s.error}
            {s.status === 'denied' && '. Close the app, open it again, tap "Start sensors" and choose Allow.'}
          </Note>
        )}
        {names && s.raw && s.smoothed && level && (
          <Values
            rows={[
              ['Position', names.title],
              [`${names.a}, raw`, degrees(s.raw.a)],
              [`${names.a}, smoothed`, degrees(s.smoothed.a)],
              [`${names.a}, from your level`, degrees(level.a)],
              [`${names.b}, raw`, degrees(s.raw.b)],
              [`${names.b}, smoothed`, degrees(s.smoothed.b)],
              [`${names.b}, from your level`, degrees(level.b)],
              ['Updates per second', s.hz],
              ['Level set for this position', s.posture !== null && s.level[s.posture] !== undefined],
            ]}
          />
        )}
      </Step>
      {(['portrait', 'landscape', 'down'] as const).map((p) => (
        <StillTest key={p} posture={p} sensors={s} />
      ))}
    </>
  )
}

function StillTest({ posture, sensors }: { posture: Posture; sensors: SensorSnapshot }) {
  const { id, n, title, how, a, b } = TESTS[posture]
  const [running, setRunning] = useState(false)
  const busy = useLab().busy.length > 0
  const [result, setResult] = useState<StillResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function run() {
    const release = beginBusy('sensor test')
    setRunning(true)
    setError(null)
    setResult(null)
    try {
      const r = await sensorService.measureStill()
      if (r.posture !== posture) throw new RepeatTest(`The phone was in position "${TESTS[r.posture].title}", not "${title}"`)
      setResult(r)
      const noiseOf = (v: { sd: number; range: number }) => [round(v.sd, 3), round(v.range, 2)] as const
      recordTest(id, {
        // The owner decides if the values are right. A measurement alone is not a pass.
        status: 'not-tested',
        measurements: {
          updatesPerSecond: round(r.hz),
          samples: r.samples,
          smoothingMs: C.smoothingMs,
          noise: [
            { axis: a, rawSd: noiseOf(r.rawA)[0], rawRange: noiseOf(r.rawA)[1], smoothedSd: noiseOf(r.smoothA)[0], smoothedRange: noiseOf(r.smoothA)[1] },
            { axis: b, rawSd: noiseOf(r.rawB)[0], rawRange: noiseOf(r.rawB)[1], smoothedSd: noiseOf(r.smoothB)[0], smoothedRange: noiseOf(r.smoothB)[1] },
          ],
          levelSet: sensors.level[posture] !== undefined,
        },
        errors: [],
      })
    } catch (e) {
      setError(exactError(e))
      recordTest(id, { status: e instanceof RepeatTest ? 'not-tested' : 'fail', errors: [exactError(e)] })
    } finally {
      setRunning(false)
      release()
    }
  }

  const failure = SENSOR_ERROR[sensors.status]
  return (
    <Step n={n} title={title}>
      <TestLine id={id} />
      <p className="muted">{how} Keep the phone still for {C.stillTestMs / 1000} seconds.</p>
      <Actions>
        {failure ? (
          <Button onClick={() => recordTest(id, { status: failure, errors: [sensors.error ?? sensors.status] })}>Save this sensor error</Button>
        ) : (
          <Button variant="primary" disabled={sensors.status !== 'live' || busy} onClick={() => void run()}>
            {running ? 'Hold still...' : 'Measure noise'}
          </Button>
        )}
      </Actions>
      {sensors.status === 'live' && sensors.posture !== posture && <Note>Position now: {sensors.posture ? TESTS[sensors.posture].title : 'unknown'}.</Note>}
      {error && <Note kind="error">{error}</Note>}
      {result && (
        <>
          <Values
            rows={[
              ['Updates per second', round(result.hz)],
              [`${a} noise, raw`, `±${round(result.rawA.sd, 2)}°, range ${round(result.rawA.range, 2)}°`],
              [`${a} noise, smoothed`, `±${round(result.smoothA.sd, 2)}°, range ${round(result.smoothA.range, 2)}°`],
              [`${b} noise, raw`, `±${round(result.rawB.sd, 2)}°, range ${round(result.rawB.range, 2)}°`],
              [`${b} noise, smoothed`, `±${round(result.smoothB.sd, 2)}°, range ${round(result.smoothB.range, 2)}°`],
            ]}
          />
          <OwnerQuestion
            testId={id}
            question="Do the live values follow the phone correctly in this position?"
            onAnswer={(answer) => recordTest(id, { status: answer === 'Yes' ? 'pass' : 'fail' })}
          />
        </>
      )}
    </Step>
  )
}
