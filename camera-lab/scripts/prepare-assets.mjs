// Copies the MediaPipe vision WASM files from the npm package to public/mediapipe.
// It also checks that the three committed models are present. Nothing is downloaded.
import { copyFileSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const REQUIRED_VERSION = '1.5.0'
// The module build works in the worker and on the page, so the classic build is not needed.
const WASM_FILES = ['vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm']
const MODELS = {
  'face_landmarker.task': 3_758_596,
  'pose_landmarker_lite.task': 5_777_746,
  'efficientdet_lite0.tflite': 4_602_795,
}

const root = fileURLToPath(new URL('..', import.meta.url))
const packageDir = join(root, 'node_modules/@mediapipe/tasks-vision')
const target = join(root, 'public/mediapipe')

function stop(message) {
  console.error(`prepare-assets: ${message}`)
  process.exit(1)
}

function sizeOf(path) {
  try {
    return statSync(path).size
  } catch {
    return stop(`missing file: ${path}`)
  }
}

let version
try {
  version = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8')).version
} catch {
  stop('@mediapipe/tasks-vision is not installed. Run "npm ci" first.')
}
if (version !== REQUIRED_VERSION) stop(`@mediapipe/tasks-vision must be exactly ${REQUIRED_VERSION}, but ${version} is installed.`)

for (const [name, bytes] of Object.entries(MODELS)) {
  const actual = sizeOf(join(root, 'public/models', name))
  if (actual !== bytes) stop(`public/models/${name} has ${actual} bytes, expected ${bytes}. See docs/MODELS.md.`)
}
for (const name of WASM_FILES) if (sizeOf(join(packageDir, 'wasm', name)) === 0) stop(`empty file: ${name}`)

rmSync(target, { recursive: true, force: true })
mkdirSync(target, { recursive: true })
for (const name of WASM_FILES) copyFileSync(join(packageDir, 'wasm', name), join(target, name))
console.log(`prepare-assets: copied ${WASM_FILES.length} WASM files from tasks-vision ${version}, ${Object.keys(MODELS).length} models present`)
