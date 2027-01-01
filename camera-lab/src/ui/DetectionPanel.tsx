import { useEffect, useRef, useState } from 'react'
import { cameraService } from '../camera/cameraService'
import { tapPoint } from '../camera/tapState'
import { OBJECT_SCORE_THRESHOLD, REFERENCE_PER_SECOND, WARMUP_RESULTS } from '../detection/config'
import { detectionService } from '../detection/detectionService'
import { isInBox } from '../detection/mapResults'
import { addMarks, NO_MARKS, type Mark } from '../detection/objectMarks'
import { periodRows, referenceText } from '../detection/periods'
import { watchDetectionResults } from '../detection/recordResults'
import { recordTimedTest } from '../detection/recordTimedTest'
import type { TimedProgress } from '../detection/timedTest'
import { round } from '../diagnostics/stats'
import { recordTest, useLab, useTest } from '../diagnostics/store'
import { exactError } from '../shared/errors'
import type { DetectedObject, MeasurementRow } from '../shared/types'
import { CameraStart, ModelControls } from './DetectionParts'
import { Actions, Button, Choice, formatValue, Note, OwnerQuestion, Step, TestLine, Values } from './kit'
import { useCamera, useDetection, useSnapshot } from './services'
import './detection.css'

const MODELS = [{ value: 'object', label: 'Objects' }] as const
const percent = (score: number) => `${Math.round(score * 100)}%`
const boxText = ({ box }: DetectedObject) =>
  `Left ${percent(box.x)}, top ${percent(box.y)}, width ${percent(box.width)}, height ${percent(box.height)}`

export function DetectionPanel() {
  const { busy } = useLab()
  useEffect(() => watchDetectionResults(['object']), [])
  return (
    <>
      <Step n="7.1" title="Load and run the object model">
        <p>The model finds common objects in the live camera image. Everything runs on this phone.</p>
        <Note>
          The model knows a fixed list of 80 common objects, such as person, cup, chair, car and dog. It does not recognise sunsets, landscapes or architecture
          as scenes. It can miss luxury objects, or give them the wrong name.
        </Note>
        <CameraStart />
        <ModelControls models={MODELS} locked={busy.length > 0} />
        <TestLine id="detect-object" />
      </Step>
      <MarkStep />
      <TapStep />
      <TimedSteps />
    </>
  )
}

function ObjectHead({ item }: { item: DetectedObject }) {
  return (
    <>
      <div className="item-head">
        <span>{item.label}</span>
        <span>{percent(item.score)}</span>
      </div>
      <span className="muted">{boxText(item)}</span>
    </>
  )
}

interface Held {
  items: ReadonlyArray<{ id: number; object: DetectedObject; mark: Mark | null }>
  missed: number
}

function MarkStep() {
  const { lastResult } = useDetection()
  const saved = useTest('detect-object').measurements
  const [held, setHeld] = useState<Held | null>(null)
  const objects = lastResult?.model === 'object' ? lastResult.objects : null
  const unmarked = held?.items.filter((i) => i.mark === null).length ?? 0

  function save(): void {
    if (!held) return
    const marked = held.items.flatMap(({ object, mark }) => (mark ? [{ label: object.label, confidence: round(object.score, 2) ?? 0, mark }] : []))
    recordTest('detect-object', { measurements: addMarks(saved, marked, held.missed) })
    setHeld(null)
  }

  return (
    <Step n="7.2" title="Check the results">
      {held ? (
        <>
          <p>This result is held. Mark each object.</p>
          {held.items.length === 0 && <p>The model found no object in this result.</p>}
          <ul className="item-list">
            {held.items.map(({ id, object, mark }) => (
              <li key={id}>
                <ObjectHead item={object} />
                <Choice
                  label={`Is "${object.label}" right?`}
                  value={mark}
                  options={[
                    { value: 'Correct', label: 'Correct' },
                    { value: 'Wrong', label: 'Wrong' },
                  ]}
                  onChange={(next) => setHeld({ ...held, items: held.items.map((i) => (i.id === id ? { ...i, mark: next } : i)) })}
                />
              </li>
            ))}
          </ul>
          <p>Missed: how many clear objects did the model not find?</p>
          <div className="counter">
            <Button aria-label="One less" disabled={held.missed === 0} onClick={() => setHeld({ ...held, missed: held.missed - 1 })}>
              −
            </Button>
            <output aria-live="polite">{held.missed}</output>
            <Button aria-label="One more" onClick={() => setHeld({ ...held, missed: held.missed + 1 })}>
              +
            </Button>
          </div>
          {unmarked > 0 && <p className="muted">{unmarked} not marked yet.</p>}
          <Actions>
            <Button variant="primary" disabled={unmarked > 0} onClick={save}>
              Save marks
            </Button>
            <Button onClick={() => setHeld(null)}>Cancel</Button>
          </Actions>
        </>
      ) : (
        <>
          <p>Point the camera at some objects. Press the button to freeze the latest result, then mark it.</p>
          <Button
            variant="primary"
            disabled={!objects}
            onClick={() => objects && setHeld({ items: objects.map((object, id) => ({ id, object, mark: null })), missed: 0 })}
          >
            Hold this result
          </Button>
          <div className="live-items">
            {!objects && <p className="muted">No result yet.</p>}
            {objects?.length === 0 && <p>No object found in the latest image.</p>}
            <ul className="item-list">
              {objects?.map((object, index) => (
                <li key={index}>
                  <ObjectHead item={object} />
                </li>
              ))}
            </ul>
          </div>
          <p className="muted">
            The percentage is the confidence of the model. Objects below {percent(OBJECT_SCORE_THRESHOLD)} are not shown. Positions are parts of the camera
            image.
          </p>
        </>
      )}
      <Values
        rows={[
          ['Marked results', saved.markedResults as number],
          ['Correct', saved.markedCorrect as number],
          ['Wrong', saved.markedWrong as number],
          ['Missed', saved.markedMissed as number],
        ]}
      />
      {typeof saved.markedResults === 'number' && saved.markedResults > 0 && (
        <Button onClick={() => recordTest('detect-object', { measurements: NO_MARKS })}>Delete all marks</Button>
      )}
    </Step>
  )
}

function TapStep() {
  const point = useSnapshot(tapPoint)
  const camera = useCamera()
  const { lastResult } = useDetection()
  const objects = lastResult?.model === 'object' ? lastResult.objects : null
  const hits = point && objects ? objects.filter((o) => isInBox(point, o.box)).map((o) => o.label) : []
  const inBox = !point || !objects ? null : hits.length > 0 ? `Inside the box of: ${hits.join(', ')}` : 'In no detected box'
  return (
    <Step n="7.3" title="Tap to select">
      <p>Tap an object in the camera preview. This is the fallback for objects that the model does not know.</p>
      <Values
        rows={[
          ['Horizontal (0 = left, 1 = right)', point && round(point.x, 3)],
          ['Vertical (0 = top, 1 = bottom)', point && round(point.y, 3)],
          ['Latest object result', inBox],
        ]}
      />
      <p className="muted">The position is in the camera image, not on the screen.</p>
      <OwnerQuestion
        testId="tap-select"
        question="Is the marker at the place that you tapped?"
        disabled={!point}
        onAnswer={(answer) =>
          recordTest('tap-select', {
            status: answer === 'Yes' ? 'pass' : 'fail',
            measurements: {
              imageX: point && round(point.x, 3),
              imageY: point && round(point.y, 3),
              camera: camera.request?.facing ?? null,
              latestObjectResult: inBox,
            },
          })
        }
      />
      <TestLine id="tap-select" />
    </Step>
  )
}

const TIMED = [
  { id: 'detect-30s', n: '7.4', title: '30-second test', ms: 30_000, how: 'This test gives the normal speed.' },
  {
    id: 'detect-5min',
    n: '7.5',
    title: '5-minute test',
    ms: 300_000,
    how: 'This test shows if the phone gets slower when it is warm. Keep the app open and the phone unlocked.',
  },
] as const
type TimedId = (typeof TIMED)[number]['id']

function TimedSteps() {
  const camera = useCamera()
  const d = useDetection()
  const { busy } = useLab()
  const [running, setRunning] = useState<TimedId | null>(null)
  const [progress, setProgress] = useState<TimedProgress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)
  const loaded = d.model === 'object' && (d.status === 'ready' || d.status === 'running')
  const canStart = loaded && camera.status === 'live' && busy.length === 0

  async function start(id: TimedId, ms: number): Promise<void> {
    const video = cameraService.getVideo()
    if (!video) return
    const controller = new AbortController()
    abort.current = controller
    setRunning(id)
    setProgress(null)
    setError(null)
    try {
      detectionService.run(video)
      await recordTimedTest(id, ms, controller.signal, setProgress)
    } catch (e) {
      setError(exactError(e))
    } finally {
      setRunning(null)
    }
  }

  return TIMED.map(({ id, n, title, ms, how }) => (
    <Step key={id} n={n} title={title}>
      <p>{how}</p>
      {running === id ? (
        <>
          <p role="status">{progress?.phase === 'measuring' ? `${Math.round(progress.elapsedMs / 1000)} of ${ms / 1000} seconds` : 'Starting'}</p>
          <progress max={ms} value={progress?.elapsedMs ?? 0} aria-label={title} />
          <PeriodTable rows={periodRows(progress?.periods ?? [])} />
          <Button variant="danger" onClick={() => abort.current?.abort()}>
            Cancel test
          </Button>
        </>
      ) : (
        <>
          {!loaded && <p className="muted">Load the object model in step 7.1 first.</p>}
          {loaded && camera.status !== 'live' && <p className="muted">Start the camera in step 7.1 first.</p>}
          <Button variant="primary" disabled={!canStart} onClick={() => void start(id, ms)}>
            Start {title}
          </Button>
          <TimedResult id={id} />
        </>
      )}
      {error && <Note kind="error">{error}</Note>}
      <TestLine id={id} />
    </Step>
  ))
}

function TimedResult({ id }: { id: TimedId }) {
  const { measurements: m, updatedAt } = useTest(id)
  if (!updatedAt) return null
  const one = (key: string) => (Array.isArray(m[key]) ? null : m[key])
  const perSecond = typeof m.perSecond === 'number' ? m.perSecond : null
  return (
    <>
      {m.valid === false && <Note kind="warn">This test is not valid. {formatValue(one('invalidReason'))}. Start it again.</Note>}
      <Values
        rows={[
          ['Detections per second', perSecond],
          ['Inference, median (ms)', one('medianMs')],
          ['Inference, p95 (ms)', one('p95Ms')],
          ['Dropped frames', one('droppedFrames')],
          ['Slower at the end (%)', one('slowdownLastPeriodPercent')],
          ['Screen kept on', one('wakeLock')],
        ]}
      />
      {perSecond !== null && <p className="muted">The speed is {referenceText(perSecond)}.</p>}
      <PeriodTable rows={Array.isArray(m.periods) ? m.periods : []} />
      <p className="muted">
        Not measured: the model load and the first {WARMUP_RESULTS} results. Less than {REFERENCE_PER_SECOND} per second is not a failure.
      </p>
    </>
  )
}

const COLUMNS = [
  ['period', 'No.'],
  ['seconds', 'Seconds'],
  ['perSecond', 'Per second'],
  ['medianMs', 'Median ms'],
  ['p95Ms', 'p95 ms'],
  ['results', 'Results'],
  ['dropped', 'Dropped'],
] as const

function PeriodTable({ rows }: { rows: readonly MeasurementRow[] }) {
  if (rows.length === 0) return null
  return (
    <div className="scroll-x">
      <table>
        <thead>
          <tr>
            {COLUMNS.map(([key, label]) => (
              <th key={key} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {COLUMNS.map(([key]) => (
                <td key={key}>{formatValue(row[key])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
