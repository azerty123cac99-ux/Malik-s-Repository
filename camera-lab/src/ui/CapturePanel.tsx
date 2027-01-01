import { useState } from 'react'
import { openCamera } from '../camera/openCamera'
import { chosenProfile } from '../camera/previewSettings'
import { toSafeRow } from '../camera/trackInfo'
import { captures } from '../capture/captureStore'
import { methodState, nextMethod, type AppMethod } from '../capture/fallback'
import { megapixels, newResult, resultKey, resultLabel } from '../capture/result'
import { ratingQuestion, readFeatures, recordCaptures, runMethodA, runMethodB, runMethodC, testIdOf } from '../capture/runCapture'
import { STREAM_PROFILES, type CameraFacing, type CaptureMethod, type CaptureResult, type MeasurementRow } from '../shared/types'
import { runBusy, useIsBusy, useLiveFacing } from './cameraHooks'
import { ProfileChoice } from './CameraControls'
import { Actions, Button, Note, OwnerQuestion, Step, TestLine, Values } from './kit'
import { Thumbnails } from './PhotoViewer'
import { useCamera, useSnapshot } from './services'

const METHOD_TEXT: Record<AppMethod, string> = {
  'A-takePhoto': 'A: takePhoto',
  'B-video-frame': 'B: video frame',
  'C-native-camera': 'C: native camera',
}
const METHODS = Object.keys(METHOD_TEXT) as AppMethod[]

export function CapturePanel() {
  const camera = useCamera()
  const facing = useLiveFacing()
  const busy = useIsBusy()
  const photos = useSnapshot(captures)
  const [results, setResults] = useState<CaptureResult[]>([])
  const [photoCapabilities, setPhotoCapabilities] = useState<MeasurementRow | string | null>(null)
  const [nativeState, setNativeState] = useState<'none' | 'open' | 'no-file' | 'done'>('none')

  const live = camera.status === 'live'
  const features = readFeatures(live)
  const failed = METHODS.filter((m) => {
    const last = results.filter((r) => r.method === m).at(-1)
    return last?.outcome === 'error' || last?.outcome === 'unsupported'
  })
  const next = nextMethod(features, failed)
  const aUnsupported = methodState('A-takePhoto', features).unsupported

  function show(list: readonly CaptureResult[]) {
    // The store owns the photos. This list keeps numbers only.
    const fresh = list.map((r) => ({ ...r, blob: null }))
    setResults((old) => [...old.filter((o) => !fresh.some((f) => resultKey(f) === resultKey(o))), ...fresh])
  }

  async function runA() {
    const { results: list, photo } = await runMethodA()
    if (photo) setPhotoCapabilities(photo.row ?? photo.error)
    const first = list[0]
    if (first) recordCaptures(testIdOf(first), list, photo)
    show(list)
  }

  async function runABoth() {
    const side = facing ?? camera.request?.facing ?? 'rear'
    for (const profile of ['standard', 'high'] as const) {
      chosenProfile.set(profile)
      const snapshot = aUnsupported ? null : await openCamera({ facing: side, profile })
      if (!snapshot) {
        const result: CaptureResult = { ...newResult('A-takePhoto', side, profile), outcome: 'unsupported', error: methodState('A-takePhoto', features).reason }
        recordCaptures(testIdOf(result), [result])
        show([result])
      } else if (snapshot.status === 'live') await runA()
      else {
        const result: CaptureResult = { ...newResult('A-takePhoto', side, profile), error: snapshot.error?.exact ?? `Camera state: ${snapshot.status}` }
        recordCaptures(testIdOf(result), [result])
        show([result])
      }
    }
  }

  async function runB() {
    const result = await runMethodB()
    recordCaptures('capture-b', [result])
    show([result])
  }

  function runC(side: CameraFacing) {
    setNativeState('open')
    runMethodC(
      side,
      (result) => {
        setNativeState('done')
        recordCaptures('capture-c', [result])
        show([result])
      },
      () => setNativeState('no-file'),
    )
  }

  return (
    <>
      <Step n="3.1" title="Three capture methods">
        <Values rows={METHODS.map((m) => [METHOD_TEXT[m], methodState(m, features).reason ?? 'Ready to test'] as const)} />
        <p>{next ? `Next to try: ${METHOD_TEXT[next]}.` : 'No other method is left to try.'}</p>
        <ProfileChoice />
        {!live && <Note>Start the camera under the preview for methods A and B.</Note>}
      </Step>

      <Step n="3.2" title="A: still photo (takePhoto)">
        <p>Takes two photos: one with the maximum size that the browser reports, and one with no size. Then it checks the preview.</p>
        <Actions>
          <Button variant="primary" disabled={busy || (!live && !aUnsupported)} onClick={() => void runBusy('capture-a', aUnsupported ? runABoth : runA)}>
            Run A now
          </Button>
          <Button disabled={busy} onClick={() => void runBusy('capture-a', runABoth)}>
            Run A in both profiles
          </Button>
        </Actions>
        {photoCapabilities && (
          <div>
            <h4>Photo capabilities</h4>
            {typeof photoCapabilities === 'string' ? <p>{photoCapabilities}</p> : <Values rows={Object.entries(toSafeRow(photoCapabilities))} />}
          </div>
        )}
        <Results results={results} method="A-takePhoto" />
        <TestLine id="capture-a-standard" />
        <TestLine id="capture-a-high" />
      </Step>

      <Step n="3.3" title="B: video frame">
        <p>Copies one frame of the preview at the full video size.</p>
        <Actions>
          <Button variant="primary" disabled={busy || !live} onClick={() => void runBusy('capture-b', runB)}>
            Run B
          </Button>
        </Actions>
        <Results results={results} method="B-video-frame" />
        <TestLine id="capture-b" />
      </Step>

      <Step n="3.4" title="C: native camera">
        <Note>No live overlay is available in this mode.</Note>
        <p>The preview stops. The camera of the phone opens. Take one photo and press "Use Photo".</p>
        <Actions>
          <Button variant="primary" disabled={busy} onClick={() => runC('rear')}>
            Run C, rear
          </Button>
          <Button disabled={busy} onClick={() => runC('front')}>
            Run C, front
          </Button>
        </Actions>
        <NativeNotes state={nativeState} cameraOff={!live} />
        <Results results={results} method="C-native-camera" />
        <TestLine id="capture-c" />
      </Step>

      <Step n="3.5" title="Compare and rate">
        <Thumbnails items={photos} />
        {photos.map(({ result }) => (
          <OwnerQuestion key={result.id} testId={testIdOf(result)} question={ratingQuestion(result)} options={['Good', 'Acceptable', 'Poor']} />
        ))}
      </Step>
    </>
  )
}

export function NativeNotes({ state, cameraOff }: { state: 'none' | 'open' | 'no-file' | 'done'; cameraOff: boolean }) {
  return (
    <>
      {state === 'open' && <p role="status">Waiting for the photo.</p>}
      {state === 'no-file' && <Note>No photo arrived yet. If you cancelled, run C again. If you took a photo, wait a little longer.</Note>}
      {state !== 'none' && cameraOff && (
        <Note>The preview is off because of method C. Press "Restart camera" under the preview to continue.</Note>
      )}
    </>
  )
}

function Results({ results, method }: { results: readonly CaptureResult[]; method: CaptureMethod }) {
  return results
    .filter((r) => r.method === method)
    .map((r) => (
      <div key={r.id} className="capture-result">
        <h4>{resultLabel(r)}</h4>
        {r.outcome === 'cancelled' && <p>Cancelled. This is not an error.</p>}
        {r.outcome === 'unsupported' && <Note kind="warn">Unsupported: {r.error}</Note>}
        {r.outcome === 'error' && <Note kind="error">{r.error}</Note>}
        {(r.outcome === 'ok' || r.bytes !== null) && (
          <Values
            rows={[
              ['Camera', r.facing],
              ['Stream profile', r.profile ? STREAM_PROFILES[r.profile].label : 'None (native camera)'],
              ['Requested size', r.requestedWidth ? `${r.requestedWidth} x ${r.requestedHeight}` : 'None'],
              ['Real photo size', r.decodedWidth ? `${r.decodedWidth} x ${r.decodedHeight}` : null],
              ['Megapixels', megapixels(r)],
              ['File type', r.mimeType],
              ['File size', r.bytes === null ? null : `${(r.bytes / 1_000_000).toFixed(2)} MB`],
              ['Capture time', r.captureMs === null ? 'Not measured' : `${r.captureMs} ms`],
              ['Preview works after capture', r.previewAliveAfter ?? 'Does not apply'],
            ]}
          />
        )}
      </div>
    ))
}
