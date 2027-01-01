import { detectDisplayContext } from '../diagnostics/context'
import { Observable } from '../shared/observable'
import { readJson, writeJson } from '../shared/safeStorage'
import { parseGuide, type GuideState } from './airplaneGuide'

// Safari and the Home Screen app can share storage in some versions, so each has its own key.
const key = `camera-lab.airplane-guide.${detectDisplayContext()}.v1`

export interface GuideSnapshot {
  guide: GuideState | null
  /** False if the browser refused to save. Then the guide cannot survive the close of the app. */
  saved: boolean
}

const store = new Observable<GuideSnapshot>({ guide: parseGuide(readJson(key)), saved: true })

export const guideStore = {
  getSnapshot: store.getSnapshot,
  subscribe: store.subscribe,
  set(guide: GuideState | null): void {
    store.set({ guide, saved: writeJson(key, guide) })
  },
  change(edit: (guide: GuideState) => GuideState): void {
    const { guide } = store.getSnapshot()
    if (!guide) return
    const next = edit(guide)
    if (next !== guide) this.set(next)
  },
}
