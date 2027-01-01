import { useState } from 'react'
import { answersStatus } from '../camera/answersStatus'
import { cameraService } from '../camera/cameraService'
import { sizeText } from '../camera/trackInfo'
import { captures, type StoredCapture } from '../capture/captureStore'
import { isInAppCapture } from '../capture/result'
import { makeMirrored, MIRROR_QUESTION, mirrorExport } from '../capture/makeMirrored'
import { recordCaptures, runMethodB } from '../capture/runCapture'
import { detectionService } from '../detection/detectionService'
import { getLabState, recordTest } from '../diagnostics/store'
import type { TestId } from '../diagnostics/tests'
import type { CameraFacing, DetectionFrameResult, DetectionModelId, MeasurementRow } from '../shared/types'
import { CameraButtons } from './CameraControls'
import { runBusy, useIsBusy, useLandscape, useLiveFacing, useTrackInfo } from './cameraHooks'
import { Actions, Button, Choice, Note, OwnerQuestion, Step, TestLine, Values } from './kit'
import { useDetection, useSnapshot } from './services'

export function OrientationPanel() {
  return (
    <>
      <OverlayStep />
      <DirectionStep n="10.2" facing="rear" />
      <Step n="10.3" title="Open the front camera">
        <CameraButtons facing="front" />
        <TestLine id="camera-front" />
      </Step>
      <DirectionStep n="10.4" facing="front" />
      <MirrorStep />
    </>
  )
}

function OverlayStep() {
  const facing = useLiveFacing()
  const detection = useDetection()
  const busy = useIsBusy()
  const [model, setModel] = useState<DetectionModelId>('object')
  const [waiting, setWaiting] = useState(false)
  const running = detection.status === 'running'

  async function start() {
    setWaiting(true)
    try {
      const snapshot = detection.model === model && (detection.status === 'ready' || running) ? detection : await detectionService.load(model, 'GPU')
      const video = cameraService.getVideo()
      if (snapshot.status !== 'error' && video && cameraService.getSnapshot().status === 'live') detectionService.run(video)
    } finally {
      setWaiting(false)
    }
  }

  return (
    <Step n="10.1" title="Overlay for the position check">
      <p>The app draws real detection results on the preview. Check that each box or dot is on the correct place. Face and pose are optional.</p>
      <Choice
        label="Model"
        value={model}
        disabled={busy || waiting || running}
        options={[
          { value: 'object', label: 'Objects' },
          { value: 'face', label: 'Face' },
          { value: 'pose', label: 'Pose' },
        ]}
        onChange={setModel}
      />
      {facing === null && <Note>Start the camera first.</Note>}
      <Actions>
        <Button variant="primary" disabled={busy || waiting || running || facing === null} onClick={() => void start()}>
          Start overlay
        </Button>
        <Button disabled={busy || !running} onClick={() => detectionService.pause()}>
          Stop overlay
        </Button>
      </Actions>
      <p role="status" className="muted">
        Detection: {detection.status}
        {detection.model ? `, ${detection.model} model` : ''}
      </p>
      {detection.error && <Note kind="error">{detection.error}</Note>}
    </Step>
  )
}

const UPRIGHT = 'Is the picture upright, in the preview and in the test photo?'
const MIRROR: Record<CameraFacing, string> = {
  rear: 'Can you read text normally, in the preview and in the test photo?',
  front: 'Is the preview like a mirror, and can you read text normally in the test photo?',
}
const itemCount = (r: DetectionFrameResult | null) => (r === null ? 0 : r.model === 'object' ? r.objects.length : r.model === 'face' ? r.faces.length : r.poses.length)

const ALIGNED = 'Are the boxes or dots on the correct places?'

function DirectionStep({ n, facing }: { n: string; facing: CameraFacing }) {
  const live = useLiveFacing()
  const landscape = useLandscape()
  const info = useTrackInfo()
  const busy = useIsBusy()
  const photos = useSnapshot(captures)
  const testId: Extract<TestId, `orient-${string}`> = `orient-${facing}-${landscape ? 'landscape' : 'portrait'}`
  const ready = live === facing
  // Photos from the iPhone camera have their own rotation logic, so they do not count here.
  const photo: StoredCapture | undefined = photos
    .filter((p) => p.result.facing === facing && isInAppCapture(p.result) && p.orientation === (landscape ? 'landscape' : 'portrait'))
    .at(-1)
  const detection = useDetection()
  const hasOverlay = ready && detection.status === 'running' && itemCount(detection.lastResult) > 0
  const [overlaySeen, setOverlaySeen] = useState<readonly string[]>([])
  if (hasOverlay && !overlaySeen.includes(testId)) setOverlaySeen([...overlaySeen, testId])
  const overlayOk = overlaySeen.includes(testId)

  const sizes: MeasurementRow[] = [
    { source: 'Track settings', width: info?.settings.width ?? null, height: info?.settings.height ?? null },
    { source: 'Video element', width: info?.videoWidth ?? null, height: info?.videoHeight ?? null },
    ...(photo ? [{ source: `Last photo (${photo.orientation})`, width: photo.result.decodedWidth, height: photo.result.decodedHeight }] : []),
  ]

  function onAnswer() {
    const lab = getLabState()
    const answers = lab.results[lab.context][testId]?.answers ?? {}
    recordTest(testId, {
      status: answersStatus(answers, [UPRIGHT, MIRROR[facing], ALIGNED]),
      measurements: {
        Screen: `${window.innerWidth} x ${window.innerHeight}`,
        'Screen angle': typeof screen.orientation === 'undefined' ? null : screen.orientation.angle,
        Sizes: sizes,
      },
    })
  }

  return (
    <Step n={n} title={`Picture direction, ${facing} camera`}>
      <p>Do this two times: phone upright, then phone on its side. Turn off the rotation lock of the phone first.</p>
      <p>
        Now testing: <strong>{`${facing}, ${landscape ? 'landscape' : 'portrait'}`}</strong>
      </p>
      {!ready && <Note>Open the {facing} camera to answer.</Note>}
      {facing === 'rear' && !ready && <CameraButtons facing="rear" />}
      <Actions>
        <Button
          disabled={!ready || busy}
          onClick={() =>
            void runBusy('capture-b', async () => {
              recordCaptures('capture-b', [await runMethodB()])
            })
          }
        >
          Take a test photo
        </Button>
      </Actions>
      {photo && <img className="check-photo" src={photo.url} alt={`Last photo, ${facing} camera`} />}
      <div className="scroll-x">
        <table>
          <thead>
            <tr>
              <th>Source</th>
              <th>Width</th>
              <th>Height</th>
            </tr>
          </thead>
          <tbody>
            {sizes.map((row) => (
              <tr key={String(row.source)}>
                <td>{row.source}</td>
                <td>{row.width ?? 'Not available'}</td>
                <td>{row.height ?? 'Not available'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {ready && !photo && <Note>Take a test photo in this direction first.</Note>}
      {ready && !overlayOk && <Note>For the last question, start the overlay in 10.1 and point the camera at an object until a box appears.</Note>}
      <OwnerQuestion testId={testId} question={UPRIGHT} disabled={!ready || !photo} onAnswer={onAnswer} />
      <OwnerQuestion testId={testId} question={MIRROR[facing]} disabled={!ready || !photo} onAnswer={onAnswer} />
      <OwnerQuestion testId={testId} question={ALIGNED} options={['Yes', 'No', 'Not checked']} disabled={!ready || !overlayOk} onAnswer={onAnswer} />
      <TestLine id={`orient-${facing}-portrait`} />
      <TestLine id={`orient-${facing}-landscape`} />
    </Step>
  )
}

function MirrorStep() {
  const on = useSnapshot(mirrorExport)
  const photos = useSnapshot(captures)
  const busy = useIsBusy()
  const [error, setError] = useState<string | null>(null)
  const photo = photos.filter((p) => p.result.facing === 'front').at(-1)
  const make = (item: StoredCapture) => void runBusy('mirror-export', async () => setError(await makeMirrored(item)))
  return (
    <Step n="10.5" title="Mirrored front photo">
      <p>The normal saved photo is the original, not mirrored. You can also make a second, mirrored file.</p>
      <Choice
        label="Mirror the exported front photo"
        value={on ? 'on' : 'off'}
        disabled={busy}
        options={[
          { value: 'off', label: 'Off' },
          { value: 'on', label: 'On' },
        ]}
        onChange={(v) => {
          mirrorExport.set(v === 'on')
          if (v === 'on' && photo && !photo.mirrored) make(photo)
        }}
      />
      {!photo && <p>Take a test photo with the front camera first.</p>}
      {on && photo && !photo.mirrored && (
        <Button disabled={busy} onClick={() => make(photo)}>
          Make the mirrored copy
        </Button>
      )}
      {error && <Note kind="error">{error}</Note>}
      {on && photo?.mirrored && (
        <>
          <div className="photo-pair">
            <figure>
              <img src={photo.url} alt="Original front photo" />
              <figcaption>Original</figcaption>
            </figure>
            <figure>
              <img src={photo.mirrored.url} alt="Mirrored front photo" />
              <figcaption>Mirrored</figcaption>
            </figure>
          </div>
          <Values
            rows={[
              ['Original', `${sizeText(photo.result.decodedWidth, photo.result.decodedHeight)}, ${photo.result.bytes} bytes`],
              ['Mirrored', `${sizeText(photo.mirrored.width, photo.mirrored.height)}, ${photo.mirrored.blob.size} bytes`],
            ]}
          />
          {photo.mirrored.reduced && <Note kind="warn">The browser could not make the full size. The mirrored photo is smaller than the original.</Note>}
          <p className="muted">The mirrored file is compressed again as JPEG (quality 95%), so it loses a little quality. The original file did not change.</p>
          <OwnerQuestion testId="mirror-export" question={MIRROR_QUESTION} onAnswer={(a) => recordTest('mirror-export', { status: a === 'Yes' ? 'pass' : 'fail' })} />
        </>
      )}
      <TestLine id="mirror-export" />
    </Step>
  )
}
