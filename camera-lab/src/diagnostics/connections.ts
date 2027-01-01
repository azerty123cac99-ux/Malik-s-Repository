import { Observable } from '../shared/observable'
import type { BlockedConnections } from '../shared/types'

/** Counts for the page and the worker. The detection client forwards the worker counts. */
export const connections = new Observable<BlockedConnections>({
  pageCspEvents: 0,
  workerCspEvents: 0,
  pageExternalAttempts: 0,
  workerExternalAttempts: 0,
  hosts: [],
})

export function addHosts(hosts: readonly string[]): void {
  const current = connections.getSnapshot().hosts
  const merged = [...new Set([...current, ...hosts])].sort()
  if (merged.length !== current.length) connections.update({ hosts: merged })
}
