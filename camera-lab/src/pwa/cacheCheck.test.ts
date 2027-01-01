import { describe, expect, it } from 'vitest'
import { findBadFiles, sha256Hex } from './cacheCheck'

const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer

describe('sha256Hex', () => {
  it('matches a known value', async () => {
    expect(await sha256Hex(bytes('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
})

describe('findBadFiles', () => {
  it('separates good, missing and damaged files', async () => {
    const entry = async (url: string, text: string) => ({ url, size: text.length, sha256: await sha256Hex(bytes(text)) })
    const good = await entry('/good', 'good')
    const gone = await entry('/gone', 'gone')
    const changed = await entry('/changed', 'original')
    const stored: Record<string, string> = { '/good': 'good', '/changed': 'originaX' }
    const cache = {
      match: async (url: RequestInfo | URL) => {
        const text = stored[String(url)]
        return text === undefined ? undefined : new Response(text)
      },
    }
    expect(await findBadFiles(cache, [good, gone, changed])).toEqual({ missing: [gone], damaged: [changed] })
  })
})
