import type { ExposureStats } from './analyze'

export interface ExposureRequest {
  id: number
  bitmap: ImageBitmap
  wantMask: boolean
}
export type ExposureReply = { id: number; stats: ExposureStats; mask: ArrayBuffer | null; ms: number } | { id: number; error: string }
