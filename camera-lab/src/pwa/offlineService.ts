import { getLabState, recordTest } from '../diagnostics/store'
import { exactError } from '../shared/errors'
import { Observable } from '../shared/observable'
import type { OfflineService, OfflineSnapshot } from '../shared/types'
import { findBadFiles, sha256Hex, type BuildInfo } from './cacheCheck'

export type ServedFrom = 'cache' | 'network' | 'unknown'

export interface InstallProgress {
  doneFiles: number
  totalFiles: number
  doneBytes: number
  totalBytes: number
}

export interface LabOfflineSnapshot extends OfflineSnapshot {
  /** Download of a new version, while the current version stays in use. */
  updateProgress: InstallProgress | null
  /** Result of the last action, for the owner. */
  notice: string | null
  /** Where this page load came from. "unknown": the worker handled it but could not tell. Null: not checked yet. */
  servedFrom: ServedFrom | null
  /** A check, repair or update request runs. */
  working: boolean
}

interface LabOfflineService extends OfflineService {
  getSnapshot(): LabOfflineSnapshot
  /** Downloads missing or damaged files again. Finished files are kept. */
  repair(): Promise<void>
  /** Opens the page from the network, so that a login in front of the site can appear. */
  signIn(): void
}

type WorkerMessage =
  | ({ type: 'install-progress'; isUpdate: boolean } & InstallProgress)
  | { type: 'install-failed'; isUpdate: boolean; url: string; error: string }

const AUTOMATIC_RETRIES = 2
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

function unsupportedReason(): string | null {
  if (!window.isSecureContext) return 'This page is not in a secure context (HTTPS).'
  if (!('serviceWorker' in navigator)) return 'This browser does not offer service workers here. Private browsing can be the cause.'
  if (!('caches' in window)) return 'This browser does not offer the Cache API here.'
  if (!globalThis.crypto?.subtle) return 'This browser does not offer SHA-256 (crypto.subtle).'
  return null
}

function describeWorker(worker: ServiceWorker): Promise<BuildInfo> {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel()
    const timer = setTimeout(() => {
      channel.port1.close()
      reject(new Error('The service worker did not answer in 8 seconds.'))
    }, 8000)
    channel.port1.onmessage = (event: MessageEvent<BuildInfo>) => {
      clearTimeout(timer)
      channel.port1.close()
      resolve(event.data)
    }
    worker.postMessage({ type: 'describe' }, [channel.port2])
  })
}

function createOfflineService(): LabOfflineService {
  const store = new Observable<LabOfflineSnapshot>({
    state: { kind: 'not-installed' },
    updateWaiting: false,
    controlled: false,
    updateProgress: null,
    notice: null,
    servedFrom: null,
    working: false,
  })
  let started: Promise<void> | null = null
  let registration: ServiceWorkerRegistration | null = null
  let checking: Promise<void> | null = null
  let installError: string | null = null
  let retriesLeft = AUTOMATIC_RETRIES
  let reloadRequested = false
  const tracked = new WeakSet<object>()

  function onMessage(event: MessageEvent<WorkerMessage>): void {
    const message = event.data
    if (message?.type === 'install-progress') {
      const { doneFiles, totalFiles, doneBytes, totalBytes, isUpdate } = message
      const progress = { doneFiles, totalFiles, doneBytes, totalBytes }
      if (isUpdate) store.update({ updateProgress: progress })
      else store.update({ state: { kind: 'installing', ...progress } })
    } else if (message?.type === 'install-failed') {
      installError = `${message.url}: ${message.error}`
    }
  }

  function onControllerChange(): void {
    store.update({ controlled: navigator.serviceWorker.controller !== null })
    // The first install also changes the controller. Only the update button may cause a reload, and only once.
    if (!reloadRequested) return
    reloadRequested = false
    if (getLabState().busy.length > 0) {
      store.update({ notice: 'The new version is active, but a test started. Close and open the app after the test.' })
      return
    }
    location.reload()
  }

  function watchWorker(worker: ServiceWorker, isUpdate: boolean): void {
    if (tracked.has(worker)) return
    tracked.add(worker)
    installError = null
    if (!isUpdate) store.update({ state: { kind: 'installing', doneFiles: 0, totalFiles: 0, doneBytes: 0, totalBytes: 0 } })
    let activated = false
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && isUpdate) {
        store.update({ updateWaiting: true, updateProgress: null, notice: 'A new version is ready. It waits for the update button.' })
      } else if (worker.state === 'activated') {
        activated = true
        store.update({ updateWaiting: false })
        void verify()
      } else if (worker.state === 'redundant' && !activated) {
        void onInstallFailed(isUpdate)
      }
    })
  }

  async function onInstallFailed(isUpdate: boolean): Promise<void> {
    const reason = installError ?? 'The browser stopped the download and gave no error.'
    if (isUpdate) {
      store.update({ updateProgress: null, updateWaiting: false, notice: `The new version is not complete. The current version stays in use. ${reason}` })
      return
    }
    store.update({ state: { kind: 'error', message: reason } })
    recordTest('offline-ready', { status: 'fail', errors: [reason] })
    registration = null
    if (retriesLeft > 0 && navigator.onLine) {
      retriesLeft -= 1
      await sleep(2000)
      await install()
    }
  }

  function track(reg: ServiceWorkerRegistration): void {
    registration = reg
    if (tracked.has(reg)) return
    tracked.add(reg)
    reg.addEventListener('updatefound', () => {
      if (reg.installing) watchWorker(reg.installing, reg.active !== null)
    })
    if (reg.installing) watchWorker(reg.installing, reg.active !== null)
    if (reg.waiting && reg.active) store.update({ updateWaiting: true })
  }

  async function install(): Promise<void> {
    try {
      track(await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }))
    } catch (error) {
      const message = exactError(error)
      store.update({ state: { kind: 'error', message } })
      recordTest('offline-ready', { status: 'fail', errors: [message] })
    }
  }

  async function readServedFrom(): Promise<ServedFrom> {
    const controller = navigator.serviceWorker.controller
    if (!controller) return 'network'
    try {
      return (await describeWorker(controller)).lastNavigation ?? 'unknown'
    } catch {
      return 'unknown'
    }
  }

  async function start(): Promise<void> {
    if (import.meta.env.DEV) {
      store.update({ state: { kind: 'unsupported', reason: 'The development server has no offline files.' }, servedFrom: 'network' })
      return
    }
    const reason = unsupportedReason()
    if (reason) {
      store.update({ state: { kind: 'unsupported', reason }, servedFrom: 'network' })
      recordTest('offline-ready', { status: 'unsupported', errors: [reason] })
      recordTest('offline-airplane', { status: 'unsupported', errors: [reason] })
      return
    }
    const sw = navigator.serviceWorker
    store.update({ controlled: sw.controller !== null })
    sw.addEventListener('message', onMessage)
    sw.addEventListener('controllerchange', onControllerChange)
    sw.startMessages()
    store.update({ servedFrom: await readServedFrom() })
    // With an existing registration, the browser itself looks for a new sw.js at each page load.
    const existing = await sw.getRegistration('/').catch(() => undefined)
    if (!existing?.active) return install()
    track(existing)
    // Reading 30 MB must not disturb a test that the owner started at once.
    await sleep(1500)
    while (getLabState().busy.length > 0) await sleep(1000)
    await verify()
  }

  async function check(): Promise<void> {
    const worker = registration?.active
    if (!worker) {
      if (store.getSnapshot().state.kind !== 'installing') store.update({ state: { kind: 'not-installed' } })
      return
    }
    store.update({ state: { kind: 'verifying' } })
    const startedAt = performance.now()
    try {
      const build = await describeWorker(worker)
      const cache = await caches.open(build.cache)
      const { missing, damaged } = await findBadFiles(cache, build.files)
      const page = await cache.match('/', { ignoreVary: true })
      const bad = [...missing.map((f) => f.url), ...damaged.map((f) => `${f.url} (damaged)`)]
      recordTest('offline-ready', {
        status: bad.length === 0 ? 'pass' : 'fail',
        measurements: {
          version: build.version,
          requiredFiles: build.files.length,
          requiredMB: Number((build.totalBytes / 1e6).toFixed(1)),
          missingFiles: missing.length,
          damagedFiles: damaged.length,
          checkMs: Math.round(performance.now() - startedAt),
          cachedPageHasCsp: page?.headers.has('content-security-policy') ?? false,
        },
        errors: bad.length === 0 ? [] : [`Missing or damaged: ${bad.join(', ')}`],
      })
      store.update({
        state: bad.length === 0 ? { kind: 'ready', version: build.version, files: build.files.length, bytes: build.totalBytes } : { kind: 'incomplete', missing: bad },
      })
    } catch (error) {
      const message = exactError(error)
      store.update({ state: { kind: 'error', message } })
      recordTest('offline-ready', { status: 'fail', errors: [message] })
    }
  }

  function verify(): Promise<void> {
    checking ??= check().finally(() => {
      checking = null
    })
    return checking
  }

  async function working(action: () => Promise<void>): Promise<void> {
    if (store.getSnapshot().working) return
    store.update({ working: true, notice: null })
    try {
      await action()
    } catch (error) {
      store.update({ notice: exactError(error) })
    } finally {
      store.update({ working: false })
    }
  }

  async function downloadBadFiles(worker: ServiceWorker): Promise<void> {
    const build = await describeWorker(worker)
    const cache = await caches.open(build.cache)
    const { missing, damaged } = await findBadFiles(cache, build.files)
    const bad = [...missing, ...damaged]
    const progress = {
      doneFiles: build.files.length - bad.length,
      totalFiles: build.files.length,
      doneBytes: build.totalBytes - bad.reduce((sum, f) => sum + f.size, 0),
      totalBytes: build.totalBytes,
    }
    for (const file of bad) {
      store.update({ state: { kind: 'installing', ...progress } })
      // Without the damaged copy, the service worker gets the file from the network.
      await cache.delete(file.url, { ignoreVary: true })
      const response = await fetch(file.url, { cache: 'no-store' })
      if (!response.ok || response.redirected) throw new Error(`${file.url}: HTTP ${response.status}`)
      if ((await sha256Hex(await response.clone().arrayBuffer())) !== file.sha256) {
        throw new Error(`${file.url}: the server has a different version of this file. Press "Check for update".`)
      }
      await cache.put(file.url, response)
      progress.doneFiles += 1
      progress.doneBytes += file.size
    }
  }

  return {
    getSnapshot: store.getSnapshot,
    subscribe: store.subscribe,
    register: () => (started ??= start()),
    verify,

    repair: () =>
      working(async () => {
        const worker = registration?.active
        if (!worker) return install()
        try {
          await downloadBadFiles(worker)
        } finally {
          await verify()
        }
      }),

    checkForUpdate: () =>
      working(async () => {
        if (!registration?.active) return install()
        try {
          await registration.update()
        } catch (error) {
          store.update({ notice: `The check for an update failed. You need an internet connection. If the site has a login, press "Sign in again". ${exactError(error)}` })
          return
        }
        // The "installed" event gives its own message.
        if (!registration.installing && !registration.waiting) store.update({ notice: 'No new version found.' })
      }),

    signIn: () => {
      if (getLabState().busy.length > 0) return
      location.assign('/?signin=1')
    },

    applyUpdate: async () => {
      if (getLabState().busy.length > 0) {
        store.update({ notice: `A test runs now (${getLabState().busy.join(', ')}). Update after the test.` })
        return
      }
      const waiting = registration?.waiting
      if (!waiting) {
        store.update({ updateWaiting: false, notice: 'No new version is waiting.' })
        return
      }
      reloadRequested = true
      waiting.postMessage({ type: 'activate-update' })
      await sleep(15_000)
      if (reloadRequested) {
        reloadRequested = false
        store.update({ notice: 'The new version did not start in 15 seconds. Close the app fully and open it again.' })
      }
    },
  }
}

export const offlineService = createOfflineService()
