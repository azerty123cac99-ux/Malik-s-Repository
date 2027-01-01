import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { describeBuild, renderServiceWorker } from './build-sw.mjs'
import { findProblems, MAX_BYTES, MODELS, REQUIRED, WASM } from './check-dist.mjs'
import { cspBlocksExternal } from '../src/pwa/externalProbe'

const file = (path, size = 10, sha256 = `hash-${path}`) => ({ path, size, sha256 })

function goodDist() {
  const files = [...REQUIRED.map((p) => file(p)), ...WASM.map((n) => file(`mediapipe/${n}`)), ...Object.entries(MODELS).map(([p, h]) => file(p, 10, h))]
  return { files, html: '<script src="/assets/a.js"></script>', serviceWorker: JSON.stringify(describeBuild(files)) }
}

describe('describeBuild', () => {
  it('uses "/" for the page and leaves out server files', () => {
    const urls = describeBuild(goodDist().files).files.map((f) => f.url)
    expect(urls).toContain('/')
    expect(urls).toContain('/models/face_landmarker.task')
    for (const url of ['/index.html', '/_headers', '/sw.js', '/robots.txt']) expect(urls).not.toContain(url)
  })

  it('changes the version when a file or the headers change, but not for sw.js', () => {
    const { files } = goodDist()
    const version = (list) => describeBuild(list).version
    const change = (path) => files.map((f) => (f.path === path ? { ...f, sha256: 'new' } : f))
    expect(version(change('index.html'))).not.toBe(version(files))
    expect(version(change('_headers'))).not.toBe(version(files))
    expect(version(change('sw.js'))).toBe(version(files))
  })

  it('needs exactly one placeholder', () => {
    expect(renderServiceWorker('const B = self.__CAMERA_LAB_BUILD__', { a: '$&' })).toBe('const B = {"a":"$&"}')
    expect(() => renderServiceWorker('nothing', {})).toThrow()
  })
})

describe('findProblems', () => {
  it('accepts a complete dist', () => expect(findProblems(goodDist())).toEqual([]))

  it('reports missing models, missing WASM and a wrong hash', () => {
    const dist = goodDist()
    dist.files = dist.files.filter((f) => !f.path.endsWith('.wasm') && !f.path.includes('face')).map((f) => (f.path.includes('pose') ? { ...f, sha256: 'x' } : f))
    const text = findProblems(dist).join('\n')
    expect(text).toContain('Missing WASM file: vision_wasm_module_internal.wasm')
    expect(text).toContain('Missing model: models/face_landmarker.task')
    expect(text).toContain('Wrong SHA-256 for model: models/pose_landmarker_lite.task')
    expect(text).toContain('sw.js does not match')
  })

  it('allows exactly 25 MiB and reports one byte more', () => {
    const dist = goodDist()
    dist.files.push(file('a.bin', MAX_BYTES), file('b.bin', MAX_BYTES + 1), file('assets/x.js.map'))
    const text = findProblems(dist).join('\n')
    expect(text).not.toContain('a.bin')
    expect(text).toContain('Larger than 25 MiB: b.bin')
    expect(text).toContain('Source map in dist')
  })

  it('reports external addresses in the page', () => {
    for (const html of ['<script src="https://cdn.example/x.js">', "<link href='//fonts.example/a.css'>"]) {
      expect(findProblems({ ...goodDist(), html }).join()).toContain('external address')
    }
  })
})

describe('public/_headers', () => {
  it('lets fetch reach only this site, in lines shorter than 2,000 characters', () => {
    const lines = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8').split('\n')
    const csp = lines.find((l) => l.includes('Content-Security-Policy:'))
    expect(cspBlocksExternal(csp.split('Content-Security-Policy:')[1])).toBe(true)
    expect(Math.max(...lines.map((l) => l.length))).toBeLessThan(2000)
  })
})
