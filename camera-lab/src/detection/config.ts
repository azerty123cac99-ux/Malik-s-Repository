import type { DetectionModelId } from '../shared/detectionData'

/** Longest side of the frame that goes to the model, in pixels. */
export const FRAME_LONGEST_SIDE = 640

export const MAX_FACES = 2
export const MAX_POSES = 2
export const MAX_OBJECTS = 5
export const OBJECT_SCORE_THRESHOLD = 0.4

export const MODEL_URLS: Record<DetectionModelId, string> = {
  face: '/models/face_landmarker.task',
  pose: '/models/pose_landmarker_lite.task',
  object: '/models/efficientdet_lite0.tflite',
}
export const WASM_LOADER_URL = '/mediapipe/vision_wasm_module_internal.js'
export const WASM_BINARY_URL = '/mediapipe/vision_wasm_module_internal.wasm'

/** All limits count visible time only: iOS stops workers and timers in the background. */
export const WORKER_START_TIMEOUT_MS = 15_000
export const MODEL_LOAD_TIMEOUT_MS = 90_000
export const DETECT_TIMEOUT_MS = 20_000
export const CLOSE_TIMEOUT_MS = 3_000
export const BITMAP_TIMEOUT_MS = 3_000

/** Length of one statistics period in the timed tests. */
export const PERIOD_MS = 30_000
/** Real results that are not counted at the start of a timed test. */
export const WARMUP_RESULTS = 5
/** A timed test without any result for this time is invalid. */
export const STALL_MS = 10_000
/** A line for comparison only. It never decides pass or fail. */
export const REFERENCE_PER_SECOND = 10
