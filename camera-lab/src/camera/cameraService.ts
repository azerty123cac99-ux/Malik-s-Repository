import { Observable } from '../shared/observable'
import {
  STREAM_PROFILES,
  type CameraDevice,
  type CameraError,
  type CameraRequest,
  type CameraService,
  type CameraSnapshot,
} from '../shared/types'
import { makeCameraError, mapCameraError } from './errors'
import { trackIsHealthy, waitForFrames } from './frames'
import { returnCheck } from './returnCheck'
import { facingFromTrack } from './trackInfo'

const FIRST_FRAME_TIMEOUT_MS = 8000
/** A start waits this long for an older getUserMedia call, so that two calls do not overlap. */
const OLD_CALL_WAIT_MS = 2000

/** Replaceable parts, so that the race logic can be tested without a browser. */
export interface CameraDeps {
  isSecure(): boolean
  media(): Pick<MediaDevices, 'getUserMedia' | 'enumerateDevices'> | undefined
  waitFirstFrame(video: HTMLVideoElement): Promise<boolean>
  now(): number
}

const browserDeps: CameraDeps = {
  isSecure: () => window.isSecureContext,
  media: () => navigator.mediaDevices as MediaDevices | undefined,
  waitFirstFrame: (video) => waitForFrames(video, 1, FIRST_FRAME_TIMEOUT_MS),
  now: () => performance.now(),
}

export function buildConstraints(request: CameraRequest): MediaStreamConstraints {
  const { width, height } = STREAM_PROFILES[request.profile]
  return {
    audio: false,
    video: {
      // A selected camera and a facing mode can contradict each other, so send only one.
      ...(request.deviceId ? { deviceId: { ideal: request.deviceId } } : { facingMode: { ideal: request.facing === 'front' ? 'user' : 'environment' } }),
      width: { ideal: width },
      height: { ideal: height },
    },
  }
}

export function createCameraService(deps: CameraDeps = browserDeps): CameraService {
  const state = new Observable<CameraSnapshot>({ status: 'idle', request: null, error: null, startMs: null, needsRestart: false })
  let video: HTMLVideoElement | null = null
  let stream: MediaStream | null = null
  let track: MediaStreamTrack | null = null
  let pendingCall: Promise<unknown> | null = null
  /** Each start or stop takes a new number. Work with an old number must not change the state. */
  let generation = 0

  /** The wait for frames decides if the preview works, so a play() error alone is not a fault. */
  function play(): void {
    void video?.play()?.catch(() => {})
  }

  function release(): void {
    // Forget the track first: its events must not look like a system fault.
    const old = stream
    stream = null
    track = null
    for (const t of old?.getTracks() ?? []) t.stop()
    if (video) video.srcObject = null
  }

  function watch(t: MediaStreamTrack): void {
    t.addEventListener('mute', () => {
      if (track === t && state.getSnapshot().status === 'live') state.update({ status: 'muted' })
    })
    t.addEventListener('unmute', () => {
      if (track !== t || state.getSnapshot().status !== 'muted') return
      play()
      state.update({ status: 'live', needsRestart: false })
    })
    t.addEventListener('ended', () => {
      if (track === t) state.update({ status: 'ended', needsRestart: true })
    })
  }

  function superseded(request: CameraRequest): CameraSnapshot {
    return { status: 'error', request, error: makeCameraError('superseded', 'Replaced by a newer start or stop'), startMs: null, needsRestart: false }
  }

  async function start(request: CameraRequest): Promise<CameraSnapshot> {
    const mine = ++generation
    release()
    state.set({ status: 'starting', request, error: null, startMs: null, needsRestart: false })
    const fail = (error: CameraError): CameraSnapshot => {
      release()
      state.update({ status: 'error', error })
      return state.getSnapshot()
    }

    if (!deps.isSecure()) return fail(makeCameraError('insecure', 'window.isSecureContext is false'))
    const media = deps.media()
    if (typeof media?.getUserMedia !== 'function') return fail(makeCameraError('unsupported', 'navigator.mediaDevices.getUserMedia is missing'))

    if (pendingCall) {
      await Promise.race([pendingCall, new Promise((r) => setTimeout(r, OLD_CALL_WAIT_MS))])
      if (mine !== generation) return superseded(request)
    }

    const startedAt = deps.now()
    let next: MediaStream
    try {
      const call = media.getUserMedia(buildConstraints(request))
      const settled = call.then(
        (late) => {
          if (mine !== generation) for (const t of late.getTracks()) t.stop()
        },
        () => {},
      )
      pendingCall = settled
      void settled.then(() => {
        if (pendingCall === settled) pendingCall = null
      })
      next = await call
    } catch (error) {
      return mine === generation ? fail(mapCameraError(error)) : superseded(request)
    }
    if (mine !== generation) {
      for (const t of next.getTracks()) t.stop()
      return superseded(request)
    }

    stream = next
    track = next.getVideoTracks()[0] ?? null
    if (!track) return fail(makeCameraError('unknown', 'The stream has no video track'))
    watch(track)
    if (request.deviceId) state.update({ request: { ...request, facing: facingFromTrack(track) ?? request.facing } })
    if (!video) return fail(makeCameraError('unknown', 'The preview element is missing'))
    video.srcObject = next
    play()

    const gotFrame = await deps.waitFirstFrame(video)
    if (mine !== generation) return superseded(request)
    // An "ended" event can arrive before the first frame. Keep that state.
    if (track.readyState === 'ended') {
      state.update({ status: 'ended', needsRestart: true, error: makeCameraError('busy', 'The camera track ended before the first frame') })
      return state.getSnapshot()
    }
    if (!gotFrame) {
      return fail(makeCameraError('unknown', `No video frame in ${FIRST_FRAME_TIMEOUT_MS / 1000} seconds (track ${track.readyState}, muted: ${track.muted})`))
    }
    state.update({ status: track.muted ? 'muted' : 'live', startMs: Math.round(deps.now() - startedAt) })
    return state.getSnapshot()
  }

  /** The tracks stop before this function returns. The native camera needs that. */
  function stop(): Promise<void> {
    generation += 1
    release()
    state.update({ status: 'idle', error: null, startMs: null, needsRestart: false })
    return Promise.resolve()
  }

  let hiddenAt: number | null = null

  async function checkAfterReturn(): Promise<void> {
    if (hiddenAt === null) return
    const hiddenMs = Math.round(deps.now() - hiddenAt)
    hiddenAt = null
    const { status } = state.getSnapshot()
    if (status !== 'live' && status !== 'muted' && status !== 'ended') return
    const mine = generation
    const t = track
    // iOS can pause the preview element while the track continues.
    play()
    const framesAdvance = video !== null && t?.readyState === 'live' && (await waitForFrames(video, 3, 3000))
    const ok = framesAdvance && trackIsHealthy(t)
    if (mine !== generation) return
    // The app went away again during the check, so the result has no meaning.
    if (document.visibilityState === 'hidden') return
    returnCheck.set({ hiddenMs, trackState: t?.readyState ?? 'none', trackMuted: t?.muted ?? false, framesAdvance, ok })
    if (ok) state.update({ status: 'live', needsRestart: false })
    else state.update({ needsRestart: true })
  }

  if (typeof document !== 'undefined') {
    const onHide = () => {
      hiddenAt ??= deps.now()
    }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') onHide()
      else void checkAfterReturn()
    })
    window.addEventListener('pagehide', onHide)
    window.addEventListener('pageshow', () => void checkAfterReturn())
  }

  return {
    getSnapshot: state.getSnapshot,
    subscribe: state.subscribe,
    attachVideo(next) {
      video = next
      if (!video) return
      // React does not always write the muted attribute. iOS needs it for autoplay.
      video.muted = true
      video.defaultMuted = true
      video.playsInline = true
      video.autoplay = true
      if (stream) {
        video.srcObject = stream
        play()
      }
    },
    getVideo: () => video,
    getTrack: () => track,
    start,
    restart: () => start(state.getSnapshot().request ?? { facing: 'rear', profile: 'standard' }),
    stop,
    async listCameras(): Promise<CameraDevice[]> {
      const devices = (await deps.media()?.enumerateDevices?.()) ?? []
      return devices.filter((d) => d.kind === 'videoinput').map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Camera ${i + 1} (no name)` }))
    },
  }
}

export const cameraService: CameraService = createCameraService()
