/**
 * Counts requests to another origin. Works in the page and in a worker.
 * It never blocks or changes a request: the Content-Security-Policy does the blocking.
 * Some browsers may not send a CSP event in a worker, so calls are also counted directly.
 */
export interface ExternalWatchEvent {
  kind: 'csp' | 'attempt'
  /** Host only. */
  host: string
}

function externalHost(url: string, ownOrigin: string): string | null {
  try {
    const parsed = new URL(url, ownOrigin)
    if (!/^(https?|wss?):$/.test(parsed.protocol) || parsed.origin === ownOrigin) return null
    return parsed.host
  } catch {
    return null
  }
}

interface WatchScope {
  location: { origin: string }
  fetch: typeof fetch
  addEventListener(type: string, listener: (event: Event) => void): void
}

export function watchExternalRequests(scope: WatchScope, onEvent: (event: ExternalWatchEvent) => void): void {
  const origin = scope.location.origin
  scope.addEventListener('securitypolicyviolation', (event) => {
    const blocked = (event as SecurityPolicyViolationEvent).blockedURI
    onEvent({ kind: 'csp', host: externalHost(blocked, origin) ?? (blocked || 'unknown') })
  })
  const originalFetch = scope.fetch.bind(scope)
  scope.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const host = externalHost(url, origin)
    if (host) onEvent({ kind: 'attempt', host })
    return originalFetch(input, init)
  }
}
