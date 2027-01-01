import { describe, expect, it } from 'vitest'
import { blockTestPassed, cspBlocksExternal } from './externalProbe'

describe('cspBlocksExternal', () => {
  it('accepts a policy for this site only', () => {
    expect(cspBlocksExternal("default-src 'self'; connect-src 'self'")).toBe(true)
    expect(cspBlocksExternal("default-src 'none'")).toBe(true)
    expect(cspBlocksExternal("connect-src *, default-src 'self'")).toBe(true)
  })

  it('refuses a missing or open policy', () => {
    for (const header of [null, '', "script-src 'self'", 'connect-src *', "default-src 'self'; connect-src 'self' https:", "default-src 'self' https://a.example"]) {
      expect(cspBlocksExternal(header)).toBe(false)
    }
  })
})

describe('blockTestPassed', () => {
  it('needs the rejection and the CSP event', () => {
    expect(blockTestPassed({ kind: 'done', rejected: true, cspEvent: true, error: 'x' })).toBe(true)
    expect(blockTestPassed({ kind: 'done', rejected: true, cspEvent: false, error: 'x' })).toBe(false)
    expect(blockTestPassed({ kind: 'done', rejected: false, cspEvent: true, error: null })).toBe(false)
    expect(blockTestPassed({ kind: 'no-csp' })).toBe(false)
  })
})
