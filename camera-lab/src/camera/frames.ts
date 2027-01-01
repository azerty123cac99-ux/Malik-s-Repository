type Cancel = () => void

/** Calls back once for the next frame. Older browsers have no requestVideoFrameCallback. */
function onNextFrame(video: HTMLVideoElement, callback: () => void): Cancel {
  if (typeof video.requestVideoFrameCallback === 'function') {
    const id = video.requestVideoFrameCallback(callback)
    return () => video.cancelVideoFrameCallback(id)
  }
  const startTime = video.currentTime
  const check = () => {
    if (video.videoWidth > 0 && video.currentTime !== startTime) callback()
  }
  video.addEventListener('timeupdate', check)
  video.addEventListener('loadeddata', callback)
  return () => {
    video.removeEventListener('timeupdate', check)
    video.removeEventListener('loadeddata', callback)
  }
}

/** True when `count` new frames arrive in time. False on timeout. Never hangs. */
export function waitForFrames(video: HTMLVideoElement, count: number, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    let cancel: Cancel = () => {}
    let seen = 0
    const finish = (ok: boolean) => {
      clearTimeout(timer)
      cancel()
      resolve(ok)
    }
    const timer = setTimeout(() => finish(false), timeoutMs)
    const step = () => {
      cancel()
      seen += 1
      if (seen >= count) finish(true)
      else cancel = onNextFrame(video, step)
    }
    cancel = onNextFrame(video, step)
  })
}

export function trackIsHealthy(track: MediaStreamTrack | null): boolean {
  return track !== null && track.readyState === 'live' && !track.muted
}

/** More than one frame, because one old frame can still be in the queue. */
export async function previewIsAlive(video: HTMLVideoElement | null, track: MediaStreamTrack | null, timeoutMs = 3000): Promise<boolean> {
  if (!video || !track || track.readyState !== 'live') return false
  const moving = await waitForFrames(video, 3, timeoutMs)
  return moving && trackIsHealthy(track)
}
