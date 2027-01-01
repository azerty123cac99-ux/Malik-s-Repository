import { exactError } from '../shared/errors'

/** The external host that the MediaPipe library tries to call for its own logging. */
export const PROBE_HOST = 'odml.pa.googleapis.com'

/** True if at least one policy in the header lets fetch reach only this site. */
export function cspBlocksExternal(header: string | null): boolean {
  if (!header) return false
  return header.split(',').some((policy) => {
    const directives = policy.split(';').map((d) => d.trim().toLowerCase().split(/\s+/))
    const sources = (directives.find((d) => d[0] === 'connect-src') ?? directives.find((d) => d[0] === 'default-src'))?.slice(1)
    return sources !== undefined && sources.every((s) => s === "'self'" || s === "'none'")
  })
}

export type BlockTestResult =
  /** No request was made, because the policy is not active here. */
  | { kind: 'no-csp' }
  | { kind: 'not-run'; error: string }
  | { kind: 'done'; rejected: boolean; cspEvent: boolean; error: string | null }

/** Rejected alone is not enough: a missing network also rejects. The CSP event shows the reason. */
export function blockTestPassed(result: BlockTestResult): boolean {
  return result.kind === 'done' && result.rejected && result.cspEvent
}

/** Tries one empty GET to another host. It runs only if the policy is active, and it carries no data. */
export async function runBlockTest(): Promise<BlockTestResult> {
  try {
    const page = await fetch('/', { cache: 'no-store', signal: AbortSignal.timeout(10_000) })
    if (!cspBlocksExternal(page.headers.get('content-security-policy'))) return { kind: 'no-csp' }
  } catch (error) {
    return { kind: 'not-run', error: exactError(error) }
  }
  let seen = (): void => undefined
  const event = new Promise<void>((resolve) => {
    seen = resolve
  })
  const onViolation = (e: SecurityPolicyViolationEvent) => {
    if (e.blockedURI.includes(PROBE_HOST)) seen()
  }
  document.addEventListener('securitypolicyviolation', onViolation)
  try {
    let error: string | null = null
    try {
      // no-cors: otherwise a CORS error could look like a block by the policy.
      await fetch(`https://${PROBE_HOST}/camera-lab-block-test`, {
        mode: 'no-cors',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      })
    } catch (e) {
      error = exactError(e)
    }
    const cspEvent = await Promise.race([event.then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 1500))])
    return { kind: 'done', rejected: error !== null, cspEvent, error }
  } finally {
    document.removeEventListener('securitypolicyviolation', onViolation)
  }
}
