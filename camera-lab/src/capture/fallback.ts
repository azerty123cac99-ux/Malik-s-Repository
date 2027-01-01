import type { CaptureMethod } from '../shared/types'

/** The methods that the app can run. D is only a reference photo from another app. */
export type AppMethod = Exclude<CaptureMethod, 'D-apple-camera'>

/** What the browser exposes now. Feature checks only, no iOS versions. */
export interface CaptureFeatures {
  imageCapture: boolean
  takePhoto: boolean
  streamLive: boolean
  canvasToBlob: boolean
  fileInput: boolean
}

export interface MethodState {
  method: AppMethod
  available: boolean
  /** Why the method cannot run now. Null if it can. */
  reason: string | null
  /** True if the function is missing. False if only the camera is off. */
  unsupported: boolean
}

const ORDER: readonly AppMethod[] = ['A-takePhoto', 'B-video-frame', 'C-native-camera']

export function methodState(method: AppMethod, f: CaptureFeatures): MethodState {
  const missing = (reason: string): MethodState => ({ method, available: false, reason, unsupported: true })
  if (method === 'C-native-camera') {
    return f.fileInput ? { method, available: true, reason: null, unsupported: false } : missing('The file input with capture is missing')
  }
  if (method === 'A-takePhoto') {
    if (!f.imageCapture) return missing('ImageCapture is missing')
    if (!f.takePhoto) return missing('ImageCapture.takePhoto is missing')
  } else if (!f.canvasToBlob) return missing('canvas.toBlob is missing')
  return f.streamLive ? { method, available: true, reason: null, unsupported: false } : { method, available: false, reason: 'Start the camera first', unsupported: false }
}

/** Next method in the order A, B, C that can run and did not fail. Null if none is left. */
export function nextMethod(features: CaptureFeatures, failed: readonly AppMethod[]): AppMethod | null {
  return ORDER.find((m) => !failed.includes(m) && methodState(m, features).available) ?? null
}
