import { useEffect, useMemo, useState } from 'react'
import { answersStatus } from '../camera/answersStatus'
import { captures, type StoredCapture } from '../capture/captureStore'
import { makeMirrored, mirrorExport } from '../capture/makeMirrored'
import { resultLabel } from '../capture/result'
import { getLabState, recordTest } from '../diagnostics/store'
import { prepareFile, shareFile, shareProblem, type ShareOutcome } from '../export/shareFile'
import type { Measurements } from '../shared/types'
import { runBusy, useIsBusy } from './cameraHooks'
import { Actions, Button, Choice, Note, OwnerQuestion, Step, TestLine, Values } from './kit'
import { useSnapshot } from './services'

type ExportTest = 'export-share' | 'export-fallback'
const QUESTIONS = ['Is the photo in the Photos app?', 'Is the quality of that photo correct?', 'Is the direction of that photo correct?'] as const

/** New export: the old answers belong to another photo. */
function resetTest(id: ExportTest, measurements: Measurements): void {
  recordTest(id, { status: 'not-tested', errors: [], measurements, answers: Object.fromEntries(QUESTIONS.map((q) => [q, 'Not answered'])) })
}

function Questions({ id }: { id: ExportTest }) {
  return QUESTIONS.map((question) => (
    <OwnerQuestion
      key={question}
      testId={id}
      question={question}
      onAnswer={() => {
        const lab = getLabState()
        recordTest(id, { status: answersStatus(lab.results[lab.context][id]?.answers ?? {}, QUESTIONS) })
      }}
    />
  ))
}

export function ExportPanel() {
  const photos = useSnapshot(captures)
  const wantMirror = useSnapshot(mirrorExport)
  const busy = useIsBusy()
  const [chosenId, setChosenId] = useState<string | null>(null)
  const [mirrorError, setMirrorError] = useState<string | null>(null)
  const item: StoredCapture | undefined = photos.find((p) => p.result.id === chosenId) ?? photos[photos.length - 1]
  const front = item?.result.facing === 'front'
  const mirrored = front && wantMirror
  const blob = mirrored ? item?.mirrored?.blob : item?.result.blob
  const url = mirrored ? item?.mirrored?.url : item?.url
  // The file must exist before the tap. Safari allows the share sheet only directly after a tap.
  const file = useMemo(() => (blob ? prepareFile(blob, mirrored) : null), [blob, mirrored])
  const problem = useMemo(() => (file ? shareProblem(file) : null), [file])
  const width = mirrored ? item?.mirrored?.width : item?.result.decodedWidth
  const height = mirrored ? item?.mirrored?.height : item?.result.decodedHeight
  const numbers: Measurements = {
    Photo: item ? resultLabel(item.result) : null,
    Version: mirrored ? 'Mirrored copy' : 'Original',
    Size: width ? `${width} x ${height}` : null,
    Mime: file?.type ?? null,
    Bytes: file?.size ?? null,
  }

  return (
    <>
      <Step n="5.1" title="Choose a photo">
        {photos.length === 0 ? (
          <p>Take a photo in step 3 first.</p>
        ) : (
          <Choice label="Photo" value={item?.result.id ?? null} options={photos.map((p) => ({ value: p.result.id, label: resultLabel(p.result) }))} onChange={setChosenId} />
        )}
        {front && (
          <Choice
            label="Version"
            value={wantMirror ? 'mirrored' : 'original'}
            options={[
              { value: 'original', label: 'Original' },
              { value: 'mirrored', label: 'Mirrored copy' },
            ]}
            onChange={(v) => mirrorExport.set(v === 'mirrored')}
          />
        )}
        {item && mirrored && !item.mirrored && (
          <Button disabled={busy} onClick={() => void runBusy('mirror-export', async () => setMirrorError(await makeMirrored(item)))}>
            Make the mirrored copy
          </Button>
        )}
        {mirrorError && mirrored && !item?.mirrored && <Note kind="error">{mirrorError}</Note>}
        {file && <Values rows={Object.entries(numbers).map(([k, v]) => [k, v as string | number | null] as const)} />}
      </Step>
      <ShareStep file={file} problem={problem} numbers={numbers} />
      <FallbackStep url={url ?? null} numbers={numbers} />
    </>
  )
}

function ShareStep({ file, problem, numbers }: { file: File | null; problem: string | null; numbers: Measurements }) {
  const [outcome, setOutcome] = useState<ShareOutcome | 'open' | null>(null)

  useEffect(() => {
    if (problem) recordTest('export-share', { status: 'unsupported', errors: [problem] })
  }, [problem])

  function onShare() {
    if (!file) return
    // Nothing may run before this call, or Safari can refuse it.
    const result = shareFile(file)
    setOutcome('open')
    void result.then((r) => {
      setOutcome(r)
      if (r.kind === 'done') resetTest('export-share', { ...numbers, Outcome: 'Share sheet finished' })
      else if (r.kind === 'error') recordTest('export-share', { status: 'fail', errors: [r.exact], measurements: { ...numbers, Outcome: 'Error' } })
    })
  }

  return (
    <Step n="5.2" title="Share sheet">
      <p>Press the button. In the share sheet, choose "Save Image". Then look in the Photos app.</p>
      {problem && <Note kind="warn">Unsupported: {problem}</Note>}
      <Actions>
        <Button variant="primary" disabled={!file || problem !== null} onClick={onShare}>
          Share the photo
        </Button>
      </Actions>
      <div role="status">
        {outcome === 'open' && <p>The share sheet is open.</p>}
        {outcome !== null && outcome !== 'open' && outcome.kind === 'done' && <p>The share sheet finished. The app cannot know if the photo was saved. Check it yourself.</p>}
        {outcome !== null && outcome !== 'open' && outcome.kind === 'cancelled' && <p>You closed the share sheet. This is not an error.</p>}
        {outcome !== null && outcome !== 'open' && outcome.kind === 'error' && <Note kind="error">{outcome.exact}</Note>}
      </div>
      {outcome !== null && outcome !== 'open' && outcome.kind === 'done' && <Questions id="export-share" />}
      <TestLine id="export-share" />
    </Step>
  )
}

function FallbackStep({ url, numbers }: { url: string | null; numbers: Measurements }) {
  const [open, setOpen] = useState(false)
  const [seen, setSeen] = useState(false)
  return (
    <Step n="5.3" title="Touch and hold">
      <p>Opens the photo on the full screen. Touch and hold it, then save it. Then look in the Photos app.</p>
      <Actions>
        <Button
          variant="primary"
          disabled={!url}
          onClick={() => {
            resetTest('export-fallback', numbers)
            setOpen(true)
            setSeen(true)
          }}
        >
          Show the photo
        </Button>
      </Actions>
      {open && url && (
        <div className="viewer" role="dialog" aria-modal="true" aria-label="Save the photo" onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
          <div className="viewer-top">
            <span>Touch and hold, then save</span>
            <Button variant="primary" autoFocus onClick={() => setOpen(false)}>
              Close
            </Button>
          </div>
          <img className="save-photo" src={url} alt="Your test result" />
        </div>
      )}
      {seen && !open && <Questions id="export-fallback" />}
      <TestLine id="export-fallback" />
    </Step>
  )
}
