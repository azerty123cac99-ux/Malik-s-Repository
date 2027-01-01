import { Observable } from '../shared/observable'
import type { CaptureResult } from '../shared/types'
import type { MirroredPhoto } from './mirror'
import { resultKey } from './result'

export interface StoredCapture {
  result: CaptureResult
  /** Object URL of the original. The store revokes it. */
  url: string
  /** Screen orientation at the time of capture. */
  orientation: 'portrait' | 'landscape'
  /** Mirrored copy of a front photo, if the owner asked for it. */
  mirrored: (MirroredPhoto & { url: string }) | null
}

const MAX_CAPTURES = 6

/** Removes the oldest items above the limit, but keeps the last item of each group. */
export function keepLatest<T>(items: readonly T[], max: number, group: (item: T) => string): T[] {
  const kept = [...items]
  while (kept.length > max) {
    const index = kept.findIndex((item, i) => kept.some((other, j) => j > i && group(other) === group(item)))
    if (index < 0) break
    kept.splice(index, 1)
  }
  return kept
}

/** Photos live in memory only. Oldest first. */
export const captures = new Observable<readonly StoredCapture[]>([])

export const isLandscape = (): boolean => matchMedia('(orientation: landscape)').matches

function release(item: StoredCapture): void {
  URL.revokeObjectURL(item.url)
  if (item.mirrored) URL.revokeObjectURL(item.mirrored.url)
}

/** Keeps a successful result. Failed results have no photo and are not stored here. */
export function storeCapture(result: CaptureResult): void {
  if (result.outcome !== 'ok' || !result.blob) return
  const old = captures.getSnapshot()
  const item: StoredCapture = { result, url: URL.createObjectURL(result.blob), orientation: isLandscape() ? 'landscape' : 'portrait', mirrored: null }
  const next = keepLatest([...old.filter((c) => resultKey(c.result) !== resultKey(result)), item], MAX_CAPTURES, (c) => c.result.method)
  captures.set(next)
  for (const c of old) if (!next.includes(c)) release(c)
}

export function setMirrored(id: string, photo: MirroredPhoto): void {
  const url = URL.createObjectURL(photo.blob)
  let used = false
  captures.set(
    captures.getSnapshot().map((c) => {
      if (c.result.id !== id) return c
      used = true
      if (c.mirrored) URL.revokeObjectURL(c.mirrored.url)
      return { ...c, mirrored: { ...photo, url } }
    }),
  )
  if (!used) URL.revokeObjectURL(url)
}
