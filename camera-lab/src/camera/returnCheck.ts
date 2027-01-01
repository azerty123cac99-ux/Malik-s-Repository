import { Observable } from '../shared/observable'

/** What the camera did after the app came back from the background. */
export interface ReturnCheck {
  hiddenMs: number
  trackState: string
  trackMuted: boolean
  framesAdvance: boolean
  ok: boolean
}

export const returnCheck = new Observable<ReturnCheck | null>(null)
