/** Detection data. Separate from types.ts, so that a worker can import it without DOM types. */

export type DetectionModelId = 'face' | 'pose' | 'object'
export type DetectionDelegate = 'GPU' | 'CPU'
export type DetectionHost = 'worker' | 'main-thread'

/** Normalised 0..1 in the upright, non-mirrored video frame. */
export interface NormalizedPoint {
  x: number
  y: number
  z: number
  /** 0..1 if the model gives it, else null. */
  visibility: number | null
}

/** Normalised 0..1 in the upright, non-mirrored video frame. */
export interface NormalizedBox {
  x: number
  y: number
  width: number
  height: number
}

export interface DetectedObject {
  label: string
  score: number
  box: NormalizedBox
}

interface DetectionBase {
  /** Size of the frame that the model received. */
  frameWidth: number
  frameHeight: number
  /** Time of the frame, from performance.now() on the page. */
  timestampMs: number
  inferenceMs: number
}

export type DetectionFrameResult =
  | (DetectionBase & { model: 'face'; faces: NormalizedPoint[][] })
  | (DetectionBase & { model: 'pose'; poses: NormalizedPoint[][] })
  | (DetectionBase & { model: 'object'; objects: DetectedObject[] })
