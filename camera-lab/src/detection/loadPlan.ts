import type { DetectionDelegate, DetectionHost } from '../shared/detectionData'

export interface LoadAttempt {
  host: DetectionHost
  delegate: DetectionDelegate
}

/** Worker before page, and the requested processor before the CPU. */
export function loadPlan(requested: DetectionDelegate, hosts: readonly DetectionHost[] = ['worker', 'main-thread']): LoadAttempt[] {
  const delegates: DetectionDelegate[] = requested === 'GPU' ? ['GPU', 'CPU'] : ['CPU']
  return hosts.flatMap((host) => delegates.map((delegate) => ({ host, delegate })))
}

/** Next attempts after a failure. A broken host is not tried again with the other processor. */
export function attemptsAfter(rest: readonly LoadAttempt[], failed: LoadAttempt, hostBroken: boolean): LoadAttempt[] {
  return hostBroken ? rest.filter((a) => a.host !== failed.host) : [...rest]
}

export const HOST_TEXT: Record<DetectionHost, string> = { worker: 'Worker', 'main-thread': 'Main thread' }
