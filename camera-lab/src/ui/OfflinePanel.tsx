import { useEffect, useState } from 'react'
import { isInAppCapture } from '../capture/result'
import { connections } from '../diagnostics/connections'
import { beginBusy, recordTest, useLab } from '../diagnostics/store'
import {
  CHECK_TEXT,
  evaluateGuide,
  FACT_TEXT,
  factSummary,
  guideMeasurements,
  startGuide,
  withFact,
  withLaunch,
  type FactId,
  type GuideResult,
  type OwnerCheckId,
} from '../pwa/airplaneGuide'
import { blockTestPassed, PROBE_HOST, runBlockTest } from '../pwa/externalProbe'
import { guideStore } from '../pwa/guideStore'
import { offlineService, type InstallProgress } from '../pwa/offlineService'
import { onCapture } from '../shared/captureEvents'
import { exactError } from '../shared/errors'
import type { OfflineState } from '../shared/types'
import { Actions, Button, Note, Step, TestLine, Values } from './kit'
import './offline.css'
import { useCamera, useDetection, useOffline, useSnapshot } from './services'

const mb = (bytes: number) => (bytes / 1e6).toFixed(1)

export function OfflinePanel() {
  useEffect(() => {
    void offlineService.register()
  }, [])
  useGuideFacts()
  return (
    <>
      <Note>Safari and the Home Screen app can have separate storage. Do these tests in Safari first. Then do them again in the Home Screen app.</Note>
      <ReadyStep />
      <UpdateStep />
      <AirplaneStep />
      <ConnectionsStep />
    </>
  )
}

// ---------- 11.1 Offline files ----------

function Progress({ value }: { value: InstallProgress }) {
  if (value.totalFiles === 0) return <p>The download starts…</p>
  return (
    <>
      <progress max={value.totalBytes} value={value.doneBytes} aria-label="Download progress" />
      <p>
        {value.doneFiles} of {value.totalFiles} files, {mb(value.doneBytes)} of {mb(value.totalBytes)} MB
      </p>
    </>
  )
}

function StateText({ state }: { state: OfflineState }) {
  switch (state.kind) {
    case 'unsupported':
      return <Note kind="warn">Unsupported. {state.reason}</Note>
    case 'not-installed':
      return <p>Offline files: not installed.</p>
    case 'installing':
      return (
        <>
          <p>Download of the offline files. Keep this page open.</p>
          <Progress value={state} />
          <p className="muted">If nothing changes for one minute, close the app and open it again. Finished files are kept.</p>
        </>
      )
    case 'verifying':
      return <p>Check of every saved file…</p>
    case 'incomplete':
      return (
        <Note kind="error">
          Not ready. {state.missing.length} files are missing or damaged: {state.missing.join(', ')}
        </Note>
      )
    case 'ready':
      return (
        <Note>
          <strong>Offline ready.</strong> {state.files} files ({mb(state.bytes)} MB) were read back and checked. Version {state.version}.
        </Note>
      )
    case 'error':
      return <Note kind="error">{state.message}</Note>
  }
}

function StorageValues({ refreshKey }: { refreshKey: string }) {
  const [values, setValues] = useState<{ usage: number | null; quota: number | null; persisted: boolean | null }>({ usage: null, quota: null, persisted: null })
  useEffect(() => {
    let current = true
    const read = async () => {
      // Each call can be missing in some browsers.
      const estimate = await navigator.storage?.estimate?.().catch(() => undefined)
      const persisted = await navigator.storage?.persisted?.().catch(() => undefined)
      if (current) setValues({ usage: estimate?.usage ?? null, quota: estimate?.quota ?? null, persisted: persisted ?? null })
    }
    void read()
    return () => {
      current = false
    }
  }, [refreshKey])
  return (
    <Values
      rows={[
        ['Storage used', values.usage === null ? null : `${mb(values.usage)} MB`],
        ['Storage limit (estimate)', values.quota === null ? null : `${mb(values.quota)} MB`],
        ['Storage marked as persistent', values.persisted],
      ]}
    />
  )
}

function ReadyStep() {
  const offline = useOffline()
  const { kind } = offline.state
  const blocked = offline.working || kind === 'installing' || kind === 'verifying' || kind === 'unsupported'
  return (
    <Step n="11.1" title="Offline files">
      <TestLine id="offline-ready" />
      <div role="status">
        <StateText state={offline.state} />
      </div>
      <Actions>
        {(kind === 'incomplete' || kind === 'error' || kind === 'not-installed') && (
          <Button variant="primary" disabled={blocked} onClick={() => void offlineService.repair()}>
            Repair offline files
          </Button>
        )}
        <Button disabled={blocked} onClick={() => void offlineService.verify()}>
          Check files again
        </Button>
      </Actions>
      <Values
        rows={[
          ['This page came from', offline.servedFrom === 'cache' ? 'Offline files' : offline.servedFrom === 'network' ? 'Network' : null],
          ['Offline worker controls this page', offline.controlled],
        ]}
      />
      <StorageValues refreshKey={kind} />
      <p className="muted">iOS can delete offline files, for example when storage is low. Then this step shows missing files.</p>
    </Step>
  )
}

// ---------- 11.2 Update ----------

function UpdateStep() {
  const offline = useOffline()
  const lab = useLab()
  const cameraOn = useCamera().status === 'live'
  const testRuns = lab.busy.length > 0
  return (
    <Step n="11.2" title="App update">
      <p>A new version downloads in the background. It starts only when you press the update button, or when you close the app fully and open it again.</p>
      {offline.updateProgress && (
        <>
          <p>Download of a new version. The current version still works.</p>
          <Progress value={offline.updateProgress} />
        </>
      )}
      {offline.notice && (
        <div role="status">
          <Note>{offline.notice}</Note>
        </div>
      )}
      <Actions>
        {offline.updateWaiting ? (
          <Button variant="primary" disabled={testRuns || cameraOn} onClick={() => void offlineService.applyUpdate()}>
            Update now and reload
          </Button>
        ) : (
          <Button disabled={offline.working || offline.state.kind === 'unsupported' || offline.state.kind === 'installing'} onClick={() => void offlineService.checkForUpdate()}>
            Check for update
          </Button>
        )}
        <Button disabled={testRuns || cameraOn} onClick={() => offlineService.signIn()}>
          Sign in again
        </Button>
      </Actions>
      <p className="muted">"Sign in again" is only for a site with a login (Cloudflare Access). It loads the page again. After the login, close the app fully and open it again before you test the camera.</p>
      {offline.updateWaiting && testRuns && <p>A test runs now. Wait until it ends. An update reloads the page.</p>}
      {offline.updateWaiting && !testRuns && cameraOn && <p>Stop the camera first. An update reloads the page.</p>}
      {offline.updateWaiting && <p className="muted">Close other tabs of this app before you update.</p>}
    </Step>
  )
}

// ---------- 11.3 Airplane mode ----------

let launchNoted = false

/** Collects what the app can measure itself, in every panel, while the guide is active. */
function useGuideFacts(): void {
  const { servedFrom } = useOffline()
  const camera = useCamera()
  const detection = useDetection()

  useEffect(() => {
    if (servedFrom === null || launchNoted) return
    launchNoted = true
    const at = new Date(performance.timeOrigin).toISOString()
    guideStore.change((g) => withLaunch(g, { at, onLine: navigator.onLine, servedFrom }))
  }, [servedFrom])

  const note = (id: FactId, error: string | null) =>
    guideStore.change((g) => withFact(g, id, { at: new Date().toISOString(), onLine: navigator.onLine, error }))

  // servedFrom is a dependency because facts count only after the launch is known.
  const rear = camera.request?.facing === 'rear'
  const cameraError = camera.status === 'error' ? (camera.error?.exact ?? 'Unknown error') : null
  const cameraLive = camera.status === 'live'
  useEffect(() => {
    if (servedFrom !== null && rear && (cameraLive || cameraError)) note('camera', cameraError)
  }, [servedFrom, rear, cameraLive, cameraError])

  const { model } = detection
  const modelReady = detection.status === 'ready' || detection.status === 'running'
  const modelError = detection.status === 'error' ? (detection.error ?? 'Unknown error') : null
  useEffect(() => {
    if (servedFrom !== null && model && (modelReady || modelError)) note(model, modelError)
  }, [servedFrom, model, modelReady, modelError])

  useEffect(
    () =>
      onCapture((result) => {
        // The native camera (method C) works without this app, so it proves nothing here.
        if (isInAppCapture(result) && result.outcome === 'ok') note('capture', null)
      }),
    [],
  )
}

function CheckBox({ id, checked, disabled }: { id: OwnerCheckId; checked: boolean; disabled: boolean }) {
  return (
    <label className="check">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => {
          const value = e.target.checked
          guideStore.change((g) => ({ ...g, checks: { ...g.checks, [id]: value } }))
        }}
      />
      <span>{CHECK_TEXT[id]}</span>
    </label>
  )
}

function AirplaneStep() {
  const offline = useOffline()
  const { guide, saved } = useSnapshot(guideStore)
  const [result, setResult] = useState<GuideResult | null>(null)
  const ready = offline.state.kind === 'ready'

  const start = () => {
    setResult(null)
    guideStore.set(startGuide(new Date().toISOString()))
  }

  const answer = (worked: boolean) => {
    if (!guide) return
    const next = evaluateGuide(guide, worked)
    setResult(next)
    recordTest('offline-airplane', {
      status: next.status,
      measurements: guideMeasurements(guide),
      errors: [...next.contradictions, ...next.open.map((s) => `Step not done: ${s}`)],
      answers: { 'Did the app work in airplane mode?': worked ? 'Yes' : 'No' },
    })
    if (next.status !== 'not-tested') guideStore.change((g) => ({ ...g, finished: true }))
  }

  return (
    <Step n="11.3" title="Airplane-mode test">
      <TestLine id="offline-airplane" />
      {!guide && (
        <>
          <p>This test starts here and continues after you close the app.</p>
          {!ready && <p>First wait for &quot;Offline ready&quot; in step 11.1.</p>}
        </>
      )}
      {(!guide || guide.finished) && (
        <Actions>
          <Button variant={guide ? 'normal' : 'primary'} disabled={!ready} onClick={start}>
            {guide ? 'Start the test again' : 'Start airplane-mode test'}
          </Button>
        </Actions>
      )}
      {!saved && <Note kind="error">This browser refused to save the test. It cannot continue after you close the app.</Note>}
      {guide && (
        <>
          <ol className="guide">
            <li>Close this app fully: swipe up from the bottom, then swipe the app away.</li>
            <li>Turn on airplane mode. Turn off Wi-Fi too.</li>
            <li>
              Open the app again. Open this step and check the two boxes.
              {(['closed', 'airplane'] as const).map((id) => (
                <CheckBox key={id} id={id} checked={guide.checks[id]} disabled={guide.finished || !guide.launch} />
              ))}
            </li>
            <li>Start the rear camera (panel 2).</li>
            <li>Load the object model (panel 7).</li>
            <li>Take a photo with method A or B (panel 3).</li>
            <li>Optional: load the face model and the pose model (panel 12).</li>
            <li>Come back here and answer the question.</li>
          </ol>
          <p>What the app saw:</p>
          <Values
            rows={[
              ['App opened again', guide.launch ? 'Yes' : 'Not yet'],
              ['Browser said at opening', guide.launch ? (guide.launch.onLine ? 'Online' : 'Offline') : null],
              ['Page came from', guide.launch ? (guide.launch.servedFrom === 'cache' ? 'Offline files' : guide.launch.servedFrom === 'network' ? 'Network' : 'Unknown') : null],
              ...(Object.keys(FACT_TEXT) as FactId[]).map((id) => [FACT_TEXT[id], factSummary(guide.facts[id])] as const),
            ]}
          />
          <p className="muted">The online value of the browser is only a hint. It does not prove that the phone is offline. Your answer is necessary.</p>
          {!guide.finished && (
            <>
              <p>Did the app work in airplane mode?</p>
              <Actions>
                <Button variant="primary" disabled={!guide.launch} onClick={() => answer(true)}>
                  Yes, it worked
                </Button>
                <Button disabled={!guide.launch} onClick={() => answer(false)}>
                  No, it did not work
                </Button>
                <Button onClick={start} disabled={!ready}>
                  Start again from step 1
                </Button>
              </Actions>
            </>
          )}
        </>
      )}
      {result && (
        <div role="status">
          {result.status === 'pass' && <Note>Saved as Pass in this mode. You can turn off airplane mode.</Note>}
          {result.status === 'fail' && <Note kind="error">Saved as Fail. The report shows what the app saw.</Note>}
          {result.status === 'not-tested' && (
            <Note kind="warn">
              Not saved as Pass yet.
              <ul>
                {result.open.map((s) => (
                  <li key={s}>Still open: {s}</li>
                ))}
                {result.contradictions.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </Note>
          )}
        </div>
      )}
    </Step>
  )
}

// ---------- 11.4 External connections ----------

function ConnectionsStep() {
  const counts = useSnapshot(connections)
  const [message, setMessage] = useState<{ kind: 'info' | 'warn' | 'error'; text: string } | null>(null)
  const [running, setRunning] = useState(false)

  useEffect(() => {
    const { hosts, ...numbers } = counts
    if (hosts.length === 0) return
    // Many events can come together. Save once.
    const timer = setTimeout(() => recordTest('external-blocked', { measurements: { ...numbers, blockedHosts: hosts.join(', ') } }), 1000)
    return () => clearTimeout(timer)
  }, [counts])

  const test = async () => {
    setRunning(true)
    setMessage(null)
    const endBusy = beginBusy('Block test')
    try {
      const result = await runBlockTest()
      if (result.kind === 'no-csp') {
        setMessage({ kind: 'warn', text: 'No CSP on this server. No external request was made.' })
        return
      }
      if (result.kind === 'not-run') {
        setMessage({ kind: 'error', text: `The test did not run. ${result.error}` })
        return
      }
      const passed = blockTestPassed(result)
      const text = !result.rejected
        ? 'The browser did not block the request.'
        : result.cspEvent
          ? 'External connections blocked by policy. The request was refused, and the browser reported the policy as the reason.'
          : 'The request was refused, but the browser did not report the policy as the reason.'
      recordTest('external-blocked', {
        status: passed ? 'pass' : 'fail',
        measurements: { testRequestRefused: result.rejected, testPolicyEventSeen: result.cspEvent, testError: result.error },
        errors: passed ? [] : [`${text}${result.error ? ` ${result.error}` : ''}`],
      })
      setMessage({ kind: passed ? 'info' : 'error', text: `${text}${result.error ? ` Exact error: ${result.error}` : ''}` })
    } catch (error) {
      setMessage({ kind: 'error', text: exactError(error) })
    } finally {
      endBusy()
      setRunning(false)
    }
  }

  return (
    <Step n="11.4" title="External connections blocked by policy">
      <TestLine id="external-blocked" />
      <p>
        The detection library contains a logging request to {PROBE_HOST}. The security policy of this app tells the browser to block it. Detection must still work.
      </p>
      <Actions>
        <Button variant="primary" disabled={running} onClick={() => void test()}>
          Test the block
        </Button>
      </Actions>
      <p className="muted">The test tries one empty request to {PROBE_HOST}. It contains no photo and no result. The counts below include this test.</p>
      {message && (
        <div role="status">
          <Note kind={message.kind}>{message.text}</Note>
        </div>
      )}
      <Values
        rows={[
          ['Page: blocked by policy', counts.pageCspEvents],
          ['Page: attempts', counts.pageExternalAttempts],
          ['Detection worker: blocked by policy', counts.workerCspEvents],
          ['Detection worker: attempts', counts.workerExternalAttempts],
          ['Hosts', counts.hosts.length > 0 ? counts.hosts.join(', ') : 'None seen'],
        ]}
      />
      <p className="muted">Counts are for this page load. This app cannot prove that there is no network traffic at all. It can only show what the browser reports.</p>
    </Step>
  )
}
