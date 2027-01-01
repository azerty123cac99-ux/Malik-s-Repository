import { exactError } from '../shared/errors'
import type { CameraError, CameraErrorKind } from '../shared/types'

const ADVICE: Record<CameraErrorKind, string> = {
  denied: 'Camera access is not allowed. Allow the camera for this site in the browser or iPhone settings. Then close the app fully and open it again.',
  'no-camera': 'The browser found no camera.',
  busy: 'The camera did not start. Another app or a call can be using it. Close other camera apps and try again.',
  constraints: 'The browser refused the requested camera settings. Try the other profile.',
  insecure: 'The camera needs a secure address. Open the app with https.',
  unsupported: 'This browser has no camera access function.',
  superseded: 'A newer camera action replaced this one.',
  unknown: 'The camera did not start. Try Restart camera. If it fails again, close the app fully and open it again.',
}

const KINDS: Record<string, CameraErrorKind> = {
  NotAllowedError: 'denied',
  PermissionDeniedError: 'denied',
  SecurityError: 'denied',
  NotFoundError: 'no-camera',
  DevicesNotFoundError: 'no-camera',
  NotReadableError: 'busy',
  TrackStartError: 'busy',
  AbortError: 'busy',
  OverconstrainedError: 'constraints',
  ConstraintNotSatisfiedError: 'constraints',
}

export function makeCameraError(kind: CameraErrorKind, exact: string): CameraError {
  return { kind, message: ADVICE[kind], exact }
}

/** OverconstrainedError is not always an instance of Error, so read the name directly. */
export function mapCameraError(error: unknown): CameraError {
  const e = (typeof error === 'object' && error !== null ? error : {}) as { name?: unknown; message?: unknown; constraint?: unknown }
  const name = typeof e.name === 'string' ? e.name : ''
  const kind = KINDS[name] ?? 'unknown'
  let exact = exactError(error)
  if (exact === '[object Object]' && name) exact = `${name}: ${typeof e.message === 'string' ? e.message : ''}`
  if (kind === 'constraints' && typeof e.constraint === 'string' && e.constraint) exact += ` (constraint: ${e.constraint})`
  return makeCameraError(kind, exact)
}
