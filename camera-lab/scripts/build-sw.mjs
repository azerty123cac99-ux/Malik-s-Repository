// Writes dist/sw.js with the list of all files for offline use. Usage: node scripts/build-sw.mjs [dist]
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const sha256 = (data) => createHash('sha256').update(data).digest('hex')

/** All files in a folder with size and hash. Paths use "/" and have no leading slash. */
export function listFiles(dist) {
  return readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => {
      const full = join(e.parentPath, e.name)
      const data = readFileSync(full)
      return { path: full.slice(resolve(dist).length + 1).replaceAll('\\', '/'), size: data.length, sha256: sha256(data) }
    })
    .sort((a, b) => (a.path < b.path ? -1 : 1))
}

// _headers is a server file, sw.js cannot cache itself, and robots.txt is only for search engines.
const NOT_CACHED = new Set(['_headers', '_redirects', 'sw.js', 'robots.txt'])

/** Small files come first, so that a stopped install keeps as much as possible. */
export function describeBuild(files) {
  const precache = files
    .filter((f) => !NOT_CACHED.has(f.path))
    // The server redirects /index.html to "/". A redirected response must not be cached.
    .map((f) => ({ url: f.path === 'index.html' ? '/' : `/${f.path}`, size: f.size, sha256: f.sha256 }))
    .sort((a, b) => a.size - b.size || (a.url < b.url ? -1 : 1))
  const headers = files.find((f) => f.path === '_headers')?.sha256 ?? 'none'
  return {
    version: sha256(JSON.stringify([headers, precache])).slice(0, 12),
    headersHash: headers.slice(0, 8),
    totalBytes: precache.reduce((sum, f) => sum + f.size, 0),
    files: precache,
  }
}

const PLACEHOLDER = 'self.__CAMERA_LAB_BUILD__'

export function renderServiceWorker(template, build) {
  if (template.split(PLACEHOLDER).length !== 2) throw new Error('The service worker template must contain the placeholder once')
  return template.replace(PLACEHOLDER, () => JSON.stringify(build))
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = resolve(process.argv[2] ?? fileURLToPath(new URL('../dist', import.meta.url)))
  const build = describeBuild(listFiles(dist))
  const template = readFileSync(new URL('./sw-template.js', import.meta.url), 'utf8')
  writeFileSync(join(dist, 'sw.js'), renderServiceWorker(template, build))
  console.log(`sw.js: version ${build.version}, ${build.files.length} files, ${(build.totalBytes / 1024 / 1024).toFixed(1)} MiB`)
}
