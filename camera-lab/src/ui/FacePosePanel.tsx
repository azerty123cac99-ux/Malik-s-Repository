import { useEffect } from 'react'
import { watchDetectionResults } from '../detection/recordResults'
import { useLab } from '../diagnostics/store'
import type { DetectionModelId } from '../shared/types'
import { CameraStart, ModelControls } from './DetectionParts'
import { Step, TestLine } from './kit'

const MODELS = [
  { value: 'face', label: 'Face' },
  { value: 'pose', label: 'Pose' },
] as const satisfies ReadonlyArray<{ value: DetectionModelId; label: string }>

export function FacePosePanel() {
  const { busy } = useLab()
  useEffect(() => watchDetectionResults(['face', 'pose']), [])
  return (
    <Step n="12.1" title="Face and pose models">
      <p>These two tests are optional. A failure here does not stop the other tests.</p>
      <p className="muted">
        Choose a model, load it, and press Run. Point the camera at a person. For Pose, the whole body must be visible. The test passes when the model finds
        someone.
      </p>
      <CameraStart front />
      <ModelControls models={MODELS} locked={busy.length > 0} />
      <TestLine id="detect-face" />
      <TestLine id="detect-pose" />
    </Step>
  )
}
