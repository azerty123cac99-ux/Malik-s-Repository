import { cameraService } from '../camera/cameraService'
import { openCamera, reopenCamera } from '../camera/openCamera'
import { chosenProfile } from '../camera/previewSettings'
import { STREAM_PROFILES, type CameraFacing } from '../shared/types'
import { useIsBusy } from './cameraHooks'
import { Actions, Button, Choice } from './kit'
import { useCamera, useSnapshot } from './services'

export function ProfileChoice() {
  const profile = useSnapshot(chosenProfile)
  const camera = useCamera()
  const busy = useIsBusy()
  return (
    <Choice
      label="Stream profile"
      value={profile}
      disabled={busy}
      options={Object.values(STREAM_PROFILES).map((p) => ({ value: p.id, label: `${p.label} (ask for ${p.width} x ${p.height})` }))}
      onChange={(next) => {
        chosenProfile.set(next)
        if (camera.request && camera.request.profile !== next && (camera.status === 'live' || camera.status === 'starting')) void openCamera({ ...camera.request, profile: next })
      }}
    />
  )
}

export function CameraButtons({ facing }: { facing: CameraFacing }) {
  const camera = useCamera()
  const profile = useSnapshot(chosenProfile)
  const busy = useIsBusy()
  return (
    <Actions>
      <Button variant="primary" disabled={busy} onClick={() => void openCamera({ facing, profile })}>
        Open {facing} camera
      </Button>
      <Button disabled={busy || camera.status === 'idle'} onClick={() => void cameraService.stop()}>
        Stop
      </Button>
      <Button disabled={busy || !camera.request} onClick={() => void reopenCamera()}>
        Restart
      </Button>
    </Actions>
  )
}
