import type { CaptureResult } from './types'

/** A capture tells other modules (exposure comparison) about each new result. */
type Listener = (result: CaptureResult) => void
const listeners = new Set<Listener>()

/** Call at the moment of capture, before takePhoto or before the frame is drawn. */
const startListeners = new Set<() => void>()

export function emitCaptureStart(): void {
  for (const l of startListeners) l()
}
export function emitCapture(result: CaptureResult): void {
  for (const l of listeners) l(result)
}
export function onCaptureStart(listener: () => void): () => void {
  startListeners.add(listener)
  return () => startListeners.delete(listener)
}
export function onCapture(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
