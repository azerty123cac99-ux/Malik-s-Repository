import type { MeasurementRow, Scalar } from '../shared/types'

/** Looks for features only. It never guesses from the iOS version. */
function has(scope: object, name: string): boolean {
  return name in scope
}

function webgl2(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return gl !== null
  } catch {
    return false
  }
}

function canShareFiles(): boolean {
  try {
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'test.jpg', { type: 'image/jpeg' })
    return typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] }) === true
  } catch {
    return false
  }
}

export function readFeatures(): MeasurementRow {
  const proto = (window as { ImageCapture?: { prototype: object } }).ImageCapture?.prototype ?? {}
  return {
    ImageCapture: has(window, 'ImageCapture'),
    takePhoto: has(proto, 'takePhoto'),
    getPhotoCapabilities: has(proto, 'getPhotoCapabilities'),
    grabFrame: has(proto, 'grabFrame'),
    'Web Worker': has(window, 'Worker'),
    OffscreenCanvas: has(window, 'OffscreenCanvas'),
    WebGL2: webgl2(),
    'Web Share with files': canShareFiles(),
    'Wake Lock': has(navigator, 'wakeLock'),
    'Device orientation': has(window, 'DeviceOrientationEvent'),
    'Motion permission question': typeof (window.DeviceOrientationEvent as { requestPermission?: unknown } | undefined)?.requestPermission === 'function',
    'Video frame callback': has(HTMLVideoElement.prototype, 'requestVideoFrameCallback'),
  }
}

export interface EnvironmentValues {
  userAgent: string
  screen: string
  viewport: string
  devicePixelRatio: number
  orientation: Scalar
  secureContext: boolean
  online: boolean
}

export function readEnvironment(): EnvironmentValues {
  const legacy = (window as Window & { orientation?: number }).orientation
  return {
    userAgent: navigator.userAgent,
    screen: `${screen.width} x ${screen.height}`,
    viewport: `${innerWidth} x ${innerHeight}`,
    devicePixelRatio,
    orientation: screen.orientation ? `${screen.orientation.type}, ${screen.orientation.angle}°` : legacy === undefined ? null : `${legacy}°`,
    secureContext: isSecureContext,
    online: navigator.onLine,
  }
}
