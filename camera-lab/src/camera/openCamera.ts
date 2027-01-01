import { getLabState, recordTest } from '../diagnostics/store'
import { STREAM_PROFILES, type CameraRequest, type CameraSnapshot, type TestStatus } from '../shared/types'
import { cameraService } from './cameraService'
import { facingFromTrack, readTrackInfo, sizeText } from './trackInfo'

/** Starts the camera and stores the result of the "camera opens" test. */
export async function openCamera(request: CameraRequest): Promise<CameraSnapshot> {
  const snapshot = await cameraService.start(request)
  // A replaced start is not a result. A selected camera is an extra, not the front or rear test.
  if (snapshot.error?.kind !== 'superseded' && !request.deviceId) recordStart(request, snapshot)
  return snapshot
}

export const reopenCamera = () => openCamera(cameraService.getSnapshot().request ?? { facing: 'rear', profile: 'standard' })

function recordStart(request: CameraRequest, snapshot: CameraSnapshot): void {
  const id = request.facing === 'front' ? 'camera-front' : 'camera-rear'
  const track = cameraService.getTrack()
  const actual = facingFromTrack(track)
  const errors: string[] = []
  let result: TestStatus = 'pass'
  if (snapshot.status !== 'live') {
    const kind = snapshot.error?.kind
    result = kind === 'unsupported' || kind === 'insecure' ? 'unsupported' : 'fail'
    errors.push(snapshot.error?.exact ?? `Camera state after start: ${snapshot.status}`)
  } else if (actual && actual !== request.facing) {
    result = 'fail'
    errors.push(`Asked for the ${request.facing} camera. The browser opened the ${actual} camera.`)
  }
  const info = readTrackInfo(track, cameraService.getVideo())
  const { label, width, height } = STREAM_PROFILES[request.profile]
  const key = (name: string) => `${label}: ${name}`
  const lab = getLabState()
  const old = lab.results[lab.context][id]?.measurements ?? {}
  const other = STREAM_PROFILES[request.profile === 'high' ? 'standard' : 'high'].label
  recordTest(id, {
    // One bad profile must stay visible, even if the other profile works.
    status: result === 'pass' && old[`${other}: result`] === 'fail' ? 'fail' : result,
    errors,
    measurements: {
      [key('result')]: result,
      [key('requested')]: sizeText(width, height),
      [key('video size')]: sizeText(info?.videoWidth, info?.videoHeight),
      [key('start ms (with the permission question, if shown)')]: snapshot.startMs,
      [key('settings')]: info ? [info.settings] : [],
      [key('capabilities')]: info?.capabilities ? [info.capabilities] : 'Not available',
    },
  })
}
