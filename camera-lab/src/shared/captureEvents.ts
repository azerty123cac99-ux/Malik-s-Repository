import type { CaptureResult } from './types'

/** A capture tells other modules (exposure comparison) about each new result. */
type Listener = (result: CaptureResult) => void | Promise<void>
const listeners = new Set<Listener>()

/** Call before the capture and before its timer starts. Method C calls it before the stream stops. */
const startListeners = new Set<() => void>()

export function emitCaptureStart(): void {
  for (const l of startListeners) l()
}
/** Resolves when all listeners are finished, so that their work does not slow down the next capture. */
export async function emitCapture(result: CaptureResult): Promise<void> {
  await Promise.all(Array.from(listeners, (l) => l(result)))
}
export function onCaptureStart(listener: () => void): () => void {
  startListeners.add(listener)
  return () => startListeners.delete(listener)
}
export function onCapture(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
