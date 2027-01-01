import { useEffect, useState, useSyncExternalStore } from 'react'
import { cameraService } from '../camera/cameraService'
import { facingFromTrack, readTrackInfo, type TrackInfo } from '../camera/trackInfo'
import { isLandscape } from '../capture/captureStore'
import { beginBusy, useLab } from '../diagnostics/store'
import type { CameraFacing } from '../shared/types'
import { useCamera } from './services'

/** Track values can change without an event (for example after a rotation), so read them each second. */
export function useTrackInfo(): TrackInfo | null {
  const { status } = useCamera()
  const [info, setInfo] = useState<TrackInfo | null>(null)
  useEffect(() => {
    const read = () => setInfo(readTrackInfo(cameraService.getTrack(), cameraService.getVideo()))
    read()
    if (status === 'idle' || status === 'error') return
    const timer = setInterval(read, 1000)
    return () => clearInterval(timer)
  }, [status])
  return info
}

/** Camera that is really open, or null. */
export function useLiveFacing(): CameraFacing | null {
  const camera = useCamera()
  if (camera.status !== 'live') return null
  return facingFromTrack(cameraService.getTrack()) ?? camera.request?.facing ?? null
}

function onOrientation(listener: () => void): () => void {
  window.addEventListener('resize', listener)
  window.addEventListener('orientationchange', listener)
  return () => {
    window.removeEventListener('resize', listener)
    window.removeEventListener('orientationchange', listener)
  }
}
export const useLandscape = (): boolean => useSyncExternalStore(onOrientation, isLandscape)

export const useIsBusy = (): boolean => useLab().busy.length > 0

/** Keeps an app update away while the work runs. */
export async function runBusy<T>(name: string, work: () => Promise<T>): Promise<T> {
  const release = beginBusy(name)
  try {
    return await work()
  } finally {
    release()
  }
}
