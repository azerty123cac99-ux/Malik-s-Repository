import { Observable } from '../shared/observable'
import type { CameraSnapshot, StreamProfileId } from '../shared/types'
import type { ObjectFit } from './previewTransform'
import { facingFromTrack } from './trackInfo'

/** How the preview fills its box. The overlay must use the same value. */
export const previewFit = new Observable<ObjectFit>('contain')

/** Only the front preview is mirrored. The track knows the real camera better than the request. */
export function isPreviewMirrored(camera: CameraSnapshot, track: MediaStreamTrack | null): boolean {
  return (facingFromTrack(track) ?? camera.request?.facing ?? 'rear') === 'front'
}

/** Stream profile for the next camera start. Shared by all panels. */
export const chosenProfile = new Observable<StreamProfileId>('standard')
