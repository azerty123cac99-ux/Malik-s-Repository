import { useCallback, useEffect, useRef, type MouseEvent } from 'react'
import { cameraService } from '../camera/cameraService'
import { drawStage } from '../camera/drawStage'
import { openCamera, reopenCamera } from '../camera/openCamera'
import { chosenProfile, isPreviewMirrored, previewFit } from '../camera/previewSettings'
import { boxToImage } from '../camera/tapPoint'
import { tapPoint } from '../camera/tapState'
import { detectionService } from '../detection/detectionService'
import { useLab } from '../diagnostics/store'
import type { CameraSnapshot } from '../shared/types'
import { ExposureOverlay } from './ExposureOverlay'
import { Button, Note } from './kit'
import { useCamera, useSnapshot } from './services'
import './camera.css'

const STATUS_TEXT: Record<CameraSnapshot['status'], string> = {
  idle: 'Camera is off',
  starting: 'Camera starts. Allow the camera if the browser asks.',
  live: 'Camera is live',
  muted: 'The system paused the camera (muted)',
  ended: 'The system stopped the camera (ended)',
  error: 'Camera error',
}

/** Sticky preview. It is always mounted, and the active video is never hidden. */
export function CameraStage() {
  const camera = useCamera()
  const lab = useLab()
  const fit = useSnapshot(previewFit)
  const tap = useSnapshot(tapPoint)
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const attach = useCallback((video: HTMLVideoElement | null) => cameraService.attachVideo(video), [])
  const mirrored = isPreviewMirrored(camera, cameraService.getTrack())
  const classes = `fit-${fit}${mirrored ? ' mirrored' : ''}`
  const video = cameraService.getVideo()

  useEffect(() => {
    let track = cameraService.getTrack()
    /** Results and taps from before this time belong to another picture. */
    let validSince = performance.now()
    let staleTimer: ReturnType<typeof setTimeout> | undefined
    const draw = () => {
      clearTimeout(staleTimer)
      if (canvas.current && drawStage(canvas.current, validSince)) staleTimer = setTimeout(draw, 500)
    }
    const pictureChanged = () => {
      validSince = performance.now()
      if (tapPoint.getSnapshot()) tapPoint.set(null)
      draw()
    }
    const onCamera = () => {
      const now = cameraService.getTrack()
      if (now !== track) {
        track = now
        pictureChanged()
      } else draw()
    }
    const element = cameraService.getVideo()
    const stops = [cameraService.subscribe(onCamera), detectionService.subscribe(draw), tapPoint.subscribe(draw), previewFit.subscribe(draw)]
    // The video size changes when the phone turns.
    element?.addEventListener('resize', pictureChanged)
    window.addEventListener('resize', draw)
    const observer = typeof ResizeObserver === 'function' && box.current ? new ResizeObserver(draw) : null
    if (box.current) observer?.observe(box.current)
    draw()
    return () => {
      for (const stop of stops) stop()
      element?.removeEventListener('resize', pictureChanged)
      window.removeEventListener('resize', draw)
      observer?.disconnect()
      clearTimeout(staleTimer)
    }
  }, [])

  function onTap(event: MouseEvent<HTMLDivElement>) {
    const el = canvas.current
    const v = cameraService.getVideo()
    if (!el || !v || camera.status !== 'live') return
    const rect = el.getBoundingClientRect()
    tapPoint.set(
      boxToImage(
        { videoWidth: v.videoWidth, videoHeight: v.videoHeight, boxWidth: rect.width, boxHeight: rect.height, fit, mirrored },
        { x: event.clientX - rect.left, y: event.clientY - rect.top },
      ),
    )
  }

  const healthy = camera.status === 'live' && !camera.needsRestart
  const cycling = lab.busy.includes('camera-cycles')
  return (
    <div className="stage">
      <div className="stage-box" ref={box} onClick={onTap}>
        <video ref={attach} className={classes} muted playsInline autoPlay />
        <ExposureOverlay className={classes} />
        <canvas ref={canvas} />
        {camera.status !== 'live' && <div className="stage-off">{STATUS_TEXT[camera.status]}</div>}
      </div>
      <div className="stage-bar">
        <span className="muted" role="status">
          {camera.needsRestart && camera.status === 'live' ? 'The picture does not move' : STATUS_TEXT[camera.status]}
          {healthy && `, ${mirrored ? 'front' : 'rear'}, ${camera.request?.profile}`}
          {healthy && tap && video && (
            <>
              <br />
              Tap: x {tap.x.toFixed(3)}, y {tap.y.toFixed(3)} ({Math.round(tap.x * video.videoWidth)}, {Math.round(tap.y * video.videoHeight)} px)
            </>
          )}
        </span>
        {healthy ? (
          <Button onClick={() => previewFit.set(fit === 'cover' ? 'contain' : 'cover')}>{fit === 'cover' ? 'Show full image' : 'Fill the box'}</Button>
        ) : camera.request ? (
          <Button variant="primary" disabled={cycling} onClick={() => void reopenCamera()}>
            Restart camera
          </Button>
        ) : (
          <Button variant="primary" disabled={cycling} onClick={() => void openCamera({ facing: 'rear', profile: chosenProfile.getSnapshot() })}>
            Start rear camera
          </Button>
        )}
      </div>
      {camera.error && (
        <Note kind="error">
          {camera.error.message}
          <br />
          <span className="muted">Exact error: {camera.error.exact}</span>
        </Note>
      )}
    </div>
  )
}
