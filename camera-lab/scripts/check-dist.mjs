// Stops the build if dist is not complete. Usage: node scripts/check-dist.mjs [dist]
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describeBuild, listFiles } from './build-sw.mjs'

/** Limit of Cloudflare for one static file. */
export const MAX_BYTES = 25 * 1024 * 1024

export const REQUIRED = [
  'index.html',
  '_headers',
  'robots.txt',
  'manifest.webmanifest',
  'sw.js',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
]

/** The sources of these files are in docs/MODELS.md. Change a hash only with a deliberate model update. */
export const MODELS = {
  'models/efficientdet_lite0.tflite': '0720bf247bd76e6594ea28fa9c6f7c5242be774818997dbbeffc4da460c723bb',
  'models/face_landmarker.task': '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff',
  'models/pose_landmarker_lite.task': '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a',
}

/** Found by name, because the folder is a choice of prepare-assets.mjs. */
export const WASM = ['vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm']

/** Returns a list of problems. An empty list means that dist is good. */
export function findProblems({ files, html, serviceWorker }) {
  const problems = []
  const byPath = new Map(files.map((f) => [f.path, f]))
  for (const path of REQUIRED) if (!byPath.has(path)) problems.push(`Missing file: ${path}`)
  for (const [path, hash] of Object.entries(MODELS)) {
    const file = byPath.get(path)
    if (!file) problems.push(`Missing model: ${path}`)
    else if (file.sha256 !== hash) problems.push(`Wrong SHA-256 for model: ${path}`)
  }
  for (const name of WASM) {
    if (!files.some((f) => f.path.split('/').at(-1) === name && f.size > 0)) problems.push(`Missing WASM file: ${name}`)
  }
  for (const f of files) {
    if (f.size > MAX_BYTES) problems.push(`Larger than 25 MiB: ${f.path} (${(f.size / 1024 / 1024).toFixed(1)} MiB)`)
    if (f.path.endsWith('.map')) problems.push(`Source map in dist: ${f.path}`)
  }
  for (const [, url] of html.matchAll(/(?:src|href|content|action)\s*=\s*["']?\s*((?:https?:|wss?:)?\/\/[^"'\s>]+)/gi)) {
    problems.push(`index.html refers to an external address: ${url}`)
  }
  if (!serviceWorker.includes(JSON.stringify(describeBuild(files)))) problems.push('sw.js does not match the files in dist. Run build-sw.mjs again.')
  return problems
}

function readText(path) {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return '' // findProblems reports the missing file.
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = resolve(process.argv[2] ?? fileURLToPath(new URL('../dist', import.meta.url)))
  const files = listFiles(dist)
  const problems = findProblems({ files, html: readText(join(dist, 'index.html')), serviceWorker: readText(join(dist, 'sw.js')) })
  if (problems.length > 0) {
    console.error(`dist check failed:\n${problems.map((p) => `- ${p}`).join('\n')}`)
    process.exit(1)
  }
  const largest = files.reduce((a, b) => (b.size > a.size ? b : a))
  console.log(`dist check passed: ${files.length} files, largest ${largest.path} (${(largest.size / 1024 / 1024).toFixed(1)} MiB)`)
}
