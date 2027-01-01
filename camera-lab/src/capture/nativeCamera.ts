import type { CameraFacing, CaptureMethod, CaptureResult } from '../shared/types'
import { finishWithBlob } from './finish'
import { newResult } from './result'

export const fileInputSupported = (): boolean => 'capture' in HTMLInputElement.prototype

export interface NativeCameraEvents {
  onFile(result: CaptureResult): void
  /** The browser itself reported a cancel. */
  onCancel(result: CaptureResult): void
  /** The app is visible again, but there is no file yet. It can still arrive. This is not a cancel. */
  onNoFileYet(): void
}

const NO_FILE_HINT_MS = 4000
let disposeOld: (() => void) | null = null

/** Method C. Opens the iPhone camera view through a file input. */
export function openNativeCamera(facing: CameraFacing, stopStream: () => void, events: NativeCameraEvents): void {
  stopStream()
  openFileInput('C-native-camera', facing, facing === 'front' ? 'user' : 'environment', events)
}

/** Reference D. The owner chooses a photo that the Apple Camera app took before. */
export function openPhotoPicker(events: NativeCameraEvents): void {
  openFileInput('D-apple-camera', 'rear', null, events)
}

/** Call it directly in the tap handler: nothing here waits before input.click(). */
function openFileInput(method: CaptureMethod, facing: CameraFacing, capture: string | null, events: NativeCameraEvents): void {
  disposeOld?.()
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/*'
  if (capture) input.setAttribute('capture', capture)
  input.className = 'native-camera-input'
  input.tabIndex = -1
  input.setAttribute('aria-hidden', 'true')
  // Some WebKit versions ignore an input that is not in the document.
  document.body.append(input)

  let hint: ReturnType<typeof setTimeout> | undefined
  let wasAway = false
  const away = () => {
    wasAway = true
    clearTimeout(hint)
  }
  const back = () => {
    if (!wasAway || document.visibilityState === 'hidden') return
    clearTimeout(hint)
    hint = setTimeout(events.onNoFileYet, NO_FILE_HINT_MS)
  }
  const onVisibility = () => (document.visibilityState === 'hidden' ? away() : back())
  const dispose = () => {
    clearTimeout(hint)
    window.removeEventListener('blur', away)
    window.removeEventListener('focus', back)
    document.removeEventListener('visibilitychange', onVisibility)
    input.remove()
    if (disposeOld === dispose) disposeOld = null
  }
  disposeOld = dispose

  input.addEventListener('change', () => {
    const file = input.files?.[0]
    dispose()
    if (file) void finishWithBlob(newResult(method, facing, null), file).then(events.onFile)
    else events.onCancel({ ...newResult(method, facing, null), outcome: 'cancelled' })
  })
  input.addEventListener('cancel', () => {
    dispose()
    events.onCancel({ ...newResult(method, facing, null), outcome: 'cancelled' })
  })
  window.addEventListener('blur', away)
  window.addEventListener('focus', back)
  document.addEventListener('visibilitychange', onVisibility)
  input.click()
}
