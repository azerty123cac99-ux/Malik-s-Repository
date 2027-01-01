import { useSyncExternalStore } from 'react'
import { cameraService } from '../camera/cameraService'
import { detectionService } from '../detection/detectionService'
import { offlineService } from '../pwa/offlineService'

export function useSnapshot<T>(source: { getSnapshot(): T; subscribe(listener: () => void): () => void }): T {
  return useSyncExternalStore(
    (l) => source.subscribe(l),
    () => source.getSnapshot(),
  )
}

export const useCamera = () => useSnapshot(cameraService)
export const useDetection = () => useSnapshot(detectionService)
export const useOffline = () => useSnapshot(offlineService)
