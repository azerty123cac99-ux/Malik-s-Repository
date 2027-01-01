import type { DetectionDelegate, DetectionFrameResult, DetectionHost, DetectionModelId } from '../shared/detectionData'
import type { ExternalWatchEvent } from '../shared/externalWatch'

/** ImageData is only used when the browser cannot make an ImageBitmap. */
export type FrameImage = ImageBitmap | ImageData

export interface LoadInfo {
  modelLoadMs: number
  notes: string[]
}

export type ToWorker =
  | { type: 'load'; model: DetectionModelId; delegate: DetectionDelegate }
  | { type: 'detect'; frame: FrameImage; timestampMs: number }
  | { type: 'close' }

export type FromWorker =
  /** The worker script started. */
  | { type: 'started' }
  | { type: 'loaded'; info: LoadInfo }
  /** hostBroken: no other delegate can work here, so the page must take over. */
  | { type: 'failed'; error: string; hostBroken: boolean }
  | { type: 'result'; result: DetectionFrameResult }
  | { type: 'closed' }
  | { type: 'external'; event: ExternalWatchEvent }

/** The place where the model runs. One host holds one model. */
export interface ModelHost {
  readonly kind: DetectionHost
  load(model: DetectionModelId, delegate: DetectionDelegate): Promise<LoadInfo>
  /** Takes ownership of the frame and always closes it. */
  detect(frame: FrameImage, timestampMs: number): Promise<DetectionFrameResult>
  /** Closes the model and frees the host. Never rejects. */
  close(): Promise<void>
  /** Stops at once. Pending calls reject. */
  abort(): void
}

/** The host itself does not work (not only one model or one delegate). */
export class HostFailure extends Error {
  override name = 'HostFailure'
}

export function closeFrame(frame: FrameImage): void {
  if ('close' in frame) frame.close()
}
