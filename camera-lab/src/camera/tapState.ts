import { Observable } from '../shared/observable'

/** Point that the owner tapped: 0..1 in the upright, non-mirrored video frame. */
export const tapPoint = new Observable<{ x: number; y: number } | null>(null)
