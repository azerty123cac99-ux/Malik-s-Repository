import { useEffect, useState } from 'react'
import { cameraService } from '../camera/cameraService'
import { detectionService } from '../detection/detectionService'
import { HOST_TEXT } from '../detection/loadPlan'
import { periodStats, type InferenceSample, type PeriodStats } from '../detection/periods'
import { itemCount } from '../detection/recordResults'
import { round } from '../diagnostics/stats'
import type { CameraFacing, DetectionDelegate, DetectionModelId } from '../shared/types'
import { Actions, Button, Choice, Note, Values } from './kit'
import { useCamera, useDetection } from './services'

const LIVE_WINDOW_MS = 10_000
const STATUS = { idle: 'No model loaded', loading: 'Loading', ready: 'Loaded, paused', running: 'Running', error: 'Error' } as const
const ITEM_NAME: Record<DetectionModelId, string> = { face: 'Faces found', pose: 'People found', object: 'Objects found' }

/** Numbers of the last 10 seconds, updated once per second. */
function useLiveStats(active: boolean): PeriodStats | null {
  const [stats, setStats] = useState<PeriodStats | null>(null)
  useEffect(() => {
    if (!active) return
    const startedAt = performance.now()
    let samples: Array<InferenceSample & { atMs: number }> = []
    let drops: number[] = []
    const off = detectionService.onSample((s) => {
      if (s.kind === 'dropped') drops.push(s.atMs)
      else samples.push({ atMs: s.atMs, inferenceMs: s.inferenceMs, roundTripMs: s.roundTripMs ?? null })
    })
    const timer = setInterval(() => {
      const now = performance.now()
      const from = Math.max(startedAt, now - LIVE_WINDOW_MS)
      samples = samples.filter((s) => s.atMs >= from)
      drops = drops.filter((atMs) => atMs >= from)
      setStats(periodStats(1, now - from, samples, drops.length))
    }, 1000)
    return () => {
      off()
      clearInterval(timer)
      setStats(null)
    }
  }, [active])
  return stats
}

export function CameraStart({ front }: { front?: boolean }) {
  const camera = useCamera()
  if (camera.status === 'live') return null
  const start = (facing: CameraFacing) => void cameraService.start({ facing, profile: 'standard' })
  return (
    <>
      <p>The camera is not running. Start it first.</p>
      <Actions>
        <Button variant="primary" disabled={camera.status === 'starting'} onClick={() => start('rear')}>
          Start rear camera
        </Button>
        {front && (
          <Button disabled={camera.status === 'starting'} onClick={() => start('front')}>
            Start front camera
          </Button>
        )}
      </Actions>
      {camera.error && (
        <Note kind="error">
          {camera.error.message} ({camera.error.exact})
        </Note>
      )}
    </>
  )
}

/** Load, run, pause and close one of the given models. Only one model exists at a time. */
export function ModelControls({ models, locked }: { models: ReadonlyArray<{ value: DetectionModelId; label: string }>; locked: boolean }) {
  const camera = useCamera()
  const d = useDetection()
  const [model, setModel] = useState<DetectionModelId | null>(models[0]?.value ?? null)
  const [delegate, setDelegate] = useState<DetectionDelegate>('GPU')
  const mine = d.model !== null && models.some((m) => m.value === d.model)
  const running = mine && d.status === 'running'
  const stats = useLiveStats(running)
  const shown = mine ? d : null

  return (
    <>
      {models.length > 1 && <Choice label="Model" value={model} options={models} onChange={setModel} disabled={locked} />}
      <Choice
        label="Processor"
        value={delegate}
        options={[
          { value: 'GPU', label: 'GPU' },
          { value: 'CPU', label: 'CPU' },
        ]}
        onChange={setDelegate}
        disabled={locked}
      />
      {d.model && !mine && <Note>Another model is loaded. Load closes it first.</Note>}
      <Actions>
        <Button
          variant={mine && d.status !== 'error' ? 'normal' : 'primary'}
          disabled={locked || !model || (mine && d.status === 'loading')}
          onClick={() => model && void detectionService.load(model, delegate)}
        >
          {mine && d.status === 'loading' ? 'Loading…' : 'Load model'}
        </Button>
        {running ? (
          <Button disabled={locked} onClick={() => detectionService.pause()}>
            Pause
          </Button>
        ) : (
          <Button
            variant={mine && d.status === 'ready' ? 'primary' : 'normal'}
            disabled={locked || !mine || d.status !== 'ready' || camera.status !== 'live'}
            onClick={() => {
              const video = cameraService.getVideo()
              if (video) detectionService.run(video)
            }}
          >
            Run
          </Button>
        )}
        <Button disabled={locked || !mine} onClick={() => void detectionService.close()}>
          Close model
        </Button>
      </Actions>
      {shown?.error && <Note kind="error">{shown.error}</Note>}
      <Values
        rows={[
          ['Status', shown ? STATUS[shown.status] : STATUS.idle],
          ['Runs in', shown?.host ? HOST_TEXT[shown.host] : null],
          ['Processor asked for', shown?.requestedDelegate],
          ['Processor in use', shown?.activeDelegate],
          ['Model load', shown?.modelLoadMs == null ? null : `${round(shown.modelLoadMs, 0)} ms`],
          ['Frame size for the model', shown?.lastResult ? `${shown.lastResult.frameWidth} x ${shown.lastResult.frameHeight}` : null],
          [d.model && mine ? ITEM_NAME[d.model] : 'Items found', shown?.lastResult ? itemCount(shown.lastResult) : null],
          ['Detections per second', stats?.perSecond],
          ['Inference, median', stats?.medianMs == null ? null : `${stats.medianMs} ms`],
          ['Inference, p95', stats?.p95Ms == null ? null : `${stats.p95Ms} ms`],
          ['Frame to result, median', stats?.roundTripMedianMs == null ? null : `${stats.roundTripMedianMs} ms`],
          ['Dropped frames', stats?.dropped],
        ]}
      />
      <p className="muted">
        Live numbers are from the last 10 seconds. A dropped frame is a new camera image that did not go to the model, because the model or the page was still
        busy. This is normal.
      </p>
      {shown && shown.notes.length > 0 && (
        <Note>
          {shown.notes.map((note, index) => (
            <p key={index}>{note}</p>
          ))}
        </Note>
      )}
    </>
  )
}
