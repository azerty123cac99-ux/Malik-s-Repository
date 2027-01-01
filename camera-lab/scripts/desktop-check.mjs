/*
 * DESKTOP TEST - NOT IPHONE PROOF.
 * Checks the production build in Chromium with a fake camera: security headers, models, offline use.
 * Usage: npm run build, then: node scripts/desktop-check.mjs [port] [dist]
 * It needs Playwright with Chromium on the computer (not a dependency of this project).
 */
import { execFileSync, spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// The same host as in src/pwa/externalProbe.ts.
const PROBE_HOST = 'odml.pa.googleapis.com'
const LABEL = 'DESKTOP TEST - NOT IPHONE PROOF'
const root = fileURLToPath(new URL('..', import.meta.url))
const port = Number(process.argv[2] ?? 8787)
const dist = resolve(process.argv[3] ?? join(root, 'dist'))
const origin = `http://localhost:${port}`

/** Object detection is the main test. Face and pose are secondary: a failure there is reported only. */
const MODELS = [
  { name: 'Object', panel: /^7\. /, choice: null, primary: true },
  { name: 'Face', panel: /^12\. /, choice: 'Face', primary: false },
  { name: 'Pose', panel: /^12\. /, choice: 'Pose', primary: false },
]

const results = []
async function check(name, primary, action) {
  let detail = ''
  let good = true
  try {
    detail = (await action()) ?? ''
  } catch (error) {
    good = false
    detail = String(error.message ?? error).split('\n')[0]
  }
  results.push({ good, primary })
  console.log(`${good ? 'ok  ' : 'FAIL'} ${primary ? '' : '[secondary] '}${name}${detail ? `: ${detail}` : ''}`)
}
function expect(condition, message) {
  if (!condition) throw new Error(message)
}

function loadPlaywright() {
  const globalRoot = execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim()
  return createRequire(join(globalRoot, 'x.js'))('playwright')
}

const isUp = () => fetch(origin, { signal: AbortSignal.timeout(1000) }).then(() => true, () => false)
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
async function waitFor(what, test, tries = 100) {
  for (let i = 0; i < tries; i++) {
    if (await test()) return
    await sleep(200)
  }
  throw new Error(`Timeout: ${what}`)
}

let server = null
async function startServer() {
  expect(!(await isUp()), `Port ${port} is already in use`)
  // A process group, because wrangler starts more processes.
  server = spawn(join(root, 'node_modules/.bin/wrangler'), ['dev', '--port', String(port), '--assets', dist], {
    cwd: root,
    detached: true,
    stdio: 'ignore',
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
  })
  await waitFor('the server starts', isUp)
}
function killServer() {
  if (!server) return
  try {
    process.kill(-server.pid, 'SIGTERM')
  } catch {
    // It stopped already.
  }
  server = null
}

const CONSOLE_BLOCK = /Content Security Policy|violates the following/i

async function run(browser) {
  const context = await browser.newContext({ viewport: { width: 393, height: 852 } })
  const page = await context.newPage()
  page.setDefaultTimeout(20_000)
  const unexpected = []
  const externalAnswers = []
  let loads = 0
  page.on('load', () => (loads += 1))
  page.on('pageerror', (error) => unexpected.push(error.message))
  page.on('console', (m) => {
    if (CONSOLE_BLOCK.test(m.text()) && !m.text().includes(PROBE_HOST)) unexpected.push(m.text())
  })
  context.on('response', (r) => {
    if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== origin) externalAnswers.push(new URL(r.url()).host)
  })

  const openPanel = async (name) => {
    const head = page.getByRole('button', { name })
    if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click()
  }
  const inPanel = () => page.locator('.panel-body:visible')
  const waitReady = async () => {
    await openPanel(/^11\. /)
    await page.getByText('Offline ready.').waitFor({ timeout: 30_000 })
  }
  const startCamera = async () => {
    await openPanel(/^7\. /)
    await inPanel().getByRole('button', { name: 'Start rear camera' }).click()
    await page.waitForFunction(() => [...document.querySelectorAll('video')].some((v) => v.videoWidth > 0 && !v.paused))
  }
  const useModel = async ({ panel, choice }) => {
    await openPanel(panel)
    if (choice) await inPanel().getByRole('button', { name: choice, exact: true }).click()
    await inPanel().getByRole('button', { name: 'Load model' }).click()
    const status = inPanel().locator('.values > div').filter({ has: page.getByText('Status', { exact: true }) }).first()
    await status.getByText(/Loaded, paused|Error/).waitFor({ timeout: 30_000 })
    if ((await status.innerText()).includes('Error')) throw new Error(await inPanel().locator('.note-error').first().innerText())
    await inPanel().getByRole('button', { name: 'Run', exact: true }).click()
    await inPanel().getByText(/^\d+ x \d+$/).first().waitFor()
    const value = (label) => inPanel().locator('.values > div').filter({ hasText: label }).first().locator('dd').innerText()
    const text = `runs in ${await value('Runs in')}, ${await value('Processor in use')}, load ${await value('Model load')}`
    await inPanel().getByRole('button', { name: 'Close model' }).click()
    return text
  }

  console.log('\n-- Online --')
  let document
  await check('The page has the security policy', true, async () => {
    document = await page.goto(origin)
    const csp = document.headers()['content-security-policy'] ?? ''
    expect(csp.includes("connect-src 'self'") && csp.includes("frame-ancestors 'none'"), `CSP is "${csp}"`)
    expect(document.headers()['x-robots-tag']?.includes('noindex'), 'No noindex header')
  })
  await check('All files are verified in the cache (Offline ready)', true, waitReady)
  await check('The first install does not reload the page', true, () => expect(loads === 1, `${loads} page loads`))
  await check('The rear camera starts (fake camera)', true, startCamera)
  for (const model of MODELS) await check(`${model.name} model loads and runs`, model.primary, () => useModel(model))
  await check('An external test request is blocked by policy', true, async () => {
    await openPanel(/^11\. /)
    await page.getByRole('button', { name: 'Test the block' }).click()
    await page.getByText('the browser reported the policy as the reason').waitFor()
    return (await inPanel().locator('.values > div').filter({ hasText: /attempts|blocked by policy/ }).allInnerTexts()).join('; ').replaceAll('\n', ' ')
  })

  console.log('\n-- Offline: the server is stopped --')
  killServer()
  await waitFor('the server stops', async () => !(await isUp()))
  await check('The app opens again from the offline files', true, async () => {
    const response = await page.reload()
    expect(response?.fromServiceWorker(), 'The page did not come from the service worker')
    expect(response.headers()['content-security-policy']?.includes("connect-src 'self'"), 'The cached page has no CSP')
  })
  await check('The offline files are still complete', true, waitReady)
  await check('The rear camera starts (fake camera)', true, startCamera)
  for (const model of MODELS) await check(`${model.name} model loads and runs`, model.primary, () => useModel(model))

  console.log('\n-- Whole run --')
  await check(`No policy problem or page error, except the known block of ${PROBE_HOST}`, true, () => expect(unexpected.length === 0, unexpected.join(' | ')))
  await check('No answer from another host', true, () => expect(externalAnswers.length === 0, externalAnswers.join(', ')))
}

console.log(LABEL)
let browser = null
try {
  await startServer()
  browser = await loadPlaywright().chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
  await run(browser)
} catch (error) {
  results.push({ good: false, primary: true })
  console.error(`FAIL ${error.message}`)
} finally {
  await browser?.close()
  killServer()
}
const failed = results.filter((r) => !r.good)
console.log(`\n${LABEL}\n${results.length - failed.length} of ${results.length} checks passed, ${failed.filter((r) => !r.primary).length} secondary failures.`)
process.exitCode = failed.some((r) => r.primary) ? 1 : 0
