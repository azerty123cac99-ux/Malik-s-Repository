import { useState } from 'react'
import { captures } from '../capture/captureStore'
import { ALL_LETTERS, CRITERIA, qualityStatus, ratingKey, RATINGS, stateKey, type MethodLetter } from '../capture/quality'
import { chooseApplePhoto, runMethodA, runMethodB, runMethodC } from '../capture/runCapture'
import { sizeText } from '../camera/trackInfo'
import { getLabState, recordTest, useTest } from '../diagnostics/store'
import type { TestId } from '../diagnostics/tests'
import type { CaptureResult, TestPatch } from '../shared/types'
import { runBusy, useIsBusy, useLiveFacing } from './cameraHooks'
import { ProfileChoice } from './CameraControls'
import { NativeNotes } from './CapturePanel'
import { Actions, Button, Choice, Note, Step, TestLine, Values } from './kit'
import { Thumbnails } from './PhotoViewer'
import { useSnapshot } from './services'

type SceneId = Extract<TestId, `quality-${string}`>

const SCENES: ReadonlyArray<{ id: SceneId; label: string; help: string }> = [
  { id: 'quality-sky', label: '1. Bright sky', help: 'Sunset or bright sky with a dark foreground.' },
  { id: 'quality-window', label: '2. Window', help: 'A room with a bright window in the picture.' },
  { id: 'quality-food', label: '3. Food', help: 'Food in low indoor light.' },
  { id: 'quality-shiny', label: '4. Shiny object', help: 'A shiny or luxury object, close up.' },
  { id: 'quality-building', label: '5. Building', help: 'A building with straight vertical lines.' },
]
const METHOD_NAME: Record<MethodLetter, string> = { A: 'A: takePhoto', B: 'B: video frame', C: 'C: native camera', D: 'D: Apple Camera app (reference)' }

/** Merges first, then works out the status from the full record. */
function record(id: SceneId, patch: TestPatch): void {
  const lab = getLabState()
  const old = lab.results[lab.context][id]
  const measurements = { ...old?.measurements, ...patch.measurements }
  const answers = { ...old?.answers, ...patch.answers }
  const errors = ALL_LETTERS.flatMap((l) => {
    const error = measurements[`${l} error`]
    return typeof error === 'string' ? [`${METHOD_NAME[l]}: ${error}`] : []
  })
  recordTest(id, { ...patch, errors, status: qualityStatus(measurements, answers) })
}

function recordPhoto(id: SceneId, letter: MethodLetter, r: CaptureResult): void {
  if (r.outcome === 'cancelled') return
  const lab = getLabState()
  const old = lab.results[lab.context][id]?.answers ?? {}
  record(id, {
    // Old ratings belong to the old photo.
    answers: Object.fromEntries(CRITERIA.map((c) => ratingKey(letter, c)).filter((k) => old[k]).map((k) => [k, 'Not rated'])),
    measurements: {
      [stateKey(letter)]: r.outcome,
      [`${letter} error`]: r.error,
      [`${letter} size`]: sizeText(r.decodedWidth, r.decodedHeight),
      [`${letter} bytes`]: r.bytes,
      [`${letter} mime`]: r.mimeType,
      [`${letter} variant`]: r.variant,
      [`${letter} profile`]: r.profile,
    },
  })
}

async function bestOfA(): Promise<CaptureResult | undefined> {
  const first = (await runMethodA(['max-size'])).results[0]
  if (first?.outcome === 'ok') return first
  const second = (await runMethodA(['no-size'])).results[0]
  return second?.outcome === 'ok' ? second : (first?.outcome === 'error' ? first : second)
}

export function QualityPanel() {
  const facing = useLiveFacing()
  const busy = useIsBusy()
  const photos = useSnapshot(captures)
  const [sceneId, setSceneId] = useState<SceneId>('quality-sky')
  const [ids, setIds] = useState<Partial<Record<SceneId, Partial<Record<MethodLetter, string>>>>>({})
  const [nativeState, setNativeState] = useState<'none' | 'open' | 'no-file' | 'done'>('none')
  const [pickState, setPickState] = useState<'none' | 'open' | 'no-file' | 'done'>('none')
  const scene = SCENES.find((s) => s.id === sceneId)!
  const test = useTest(sceneId)
  const sceneIds = Object.values(ids[sceneId] ?? {})
  const scenePhotos = photos.filter((p) => sceneIds.includes(p.result.id))
  const rearLive = facing === 'rear'

  function keep(id: SceneId, letter: MethodLetter, result: CaptureResult) {
    recordPhoto(id, letter, result)
    if (result.outcome === 'ok') setIds((old) => ({ ...old, [id]: { ...old[id], [letter]: result.id } }))
  }

  async function takeAB() {
    const id = sceneId
    const a = await bestOfA()
    if (a) keep(id, 'A', a)
    keep(id, 'B', await runMethodB())
  }

  function takeC() {
    const id = sceneId
    setNativeState('open')
    setPickState('none')
    runMethodC(
      'rear',
      (result) => {
        setNativeState('done')
        keep(id, 'C', result)
      },
      () => setNativeState('no-file'),
    )
  }

  function takeD() {
    const id = sceneId
    setPickState('open')
    chooseApplePhoto(
      (result) => {
        setPickState('done')
        keep(id, 'D', result)
      },
      () => setPickState('no-file'),
    )
  }

  return (
    <>
      <Step n="4.1" title="Choose a scene">
        <Choice label="Scene" value={sceneId} disabled={busy || nativeState === 'open' || pickState === 'open'} options={SCENES.map((s) => ({ value: s.id, label: s.label }))} onChange={(id) => { setSceneId(id); setNativeState('none'); setPickState('none') }} />
        <p>{scene.help}</p>
        <ProfileChoice />
      </Step>

      <Step n="4.2" title="Take the photos from one position">
        <p>Stand still or put the phone on a support. Keep the same position for all photos.</p>
        <Note>
          First take the reference: leave this app, open the Apple Camera app, use normal photo mode at 1x, and take one photo. Do not edit it. Then come back. Do this first,
          because iOS can close Camera Lab in the background, and photos that are not rated are then lost.
        </Note>
        {!rearLive && <Note>Methods A and B need the rear camera. Start it first.</Note>}
        <Actions>
          <Button variant="primary" disabled={busy || !rearLive} onClick={() => void runBusy('quality-capture', takeAB)}>
            1. Take A and B
          </Button>
          <Button variant="primary" disabled={busy} onClick={takeC}>
            2. Take C (native camera)
          </Button>
          <Button variant="primary" disabled={busy || nativeState === 'open'} onClick={takeD}>
            3. Choose D (Apple Camera photo)
          </Button>
        </Actions>
        {pickState === 'open' && <p role="status">Tap "Photo Library", then choose the Apple Camera photo of this scene.</p>}
        {pickState === 'no-file' && <Note>No photo arrived yet. If you cancelled, choose D again.</Note>}
        <NativeNotes state={nativeState} cameraOff={facing === null} />
        <Values
          rows={ALL_LETTERS.map((l) => {
            const state = test.measurements[stateKey(l)]
            const size = test.measurements[`${l} size`]
            const text = state === 'ok' ? `Captured, ${String(size)}, ${String(test.measurements[`${l} mime`] ?? 'type not given')}` : state === 'unsupported' ? 'Unsupported' : state === 'error' ? 'Error' : 'Not tested'
            return [METHOD_NAME[l], text] as const
          })}
        />
        <p className="muted">D is only a reference. It does not change the result of the test. iOS can convert a photo when you choose it, so the app shows the type and size that it received.</p>
        {test.errors.map((e) => (
          <Note key={e} kind="error">
            {e}
          </Note>
        ))}
      </Step>

      <Step n="4.3" title="Compare and rate">
        <Thumbnails items={scenePhotos} />
        {ALL_LETTERS.filter((l) => test.measurements[stateKey(l)] === 'ok').map((l) => (
          <div key={l} className="capture-result">
            <h4>{METHOD_NAME[l]}</h4>
            {CRITERIA.map((c) => (
              <Choice
                key={c}
                label={`${l} ${c}`}
                value={test.answers[ratingKey(l, c)] ?? null}
                options={RATINGS.map((r) => ({ value: r, label: r }))}
                onChange={(answer) => record(sceneId, { answers: { [ratingKey(l, c)]: answer } })}
              />
            ))}
          </div>
        ))}
        <p className="muted">"Pass" means that this test is complete. It does not mean that the quality is good. Only ratings and sizes are saved, not photos.</p>
        {SCENES.map((s) => (
          <TestLine key={s.id} id={s.id} />
        ))}
      </Step>
    </>
  )
}
