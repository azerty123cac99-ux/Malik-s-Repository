import { useEffect, useState } from 'react'
import { readEnvironment, readFeatures } from '../diagnostics/environment'
import { recordTest, setOwnerInfo, useLab } from '../diagnostics/store'
import type { Scalar } from '../shared/types'
import { Note, Step, TestLine, Values } from './kit'
import { useOffline } from './services'

const featureText = (v: Scalar | undefined) => (v === true ? 'Available' : 'Unsupported')

export function EnvironmentPanel() {
  const lab = useLab()
  const offline = useOffline()
  const [env, setEnv] = useState(readEnvironment)
  const [features] = useState(readFeatures)
  const serviceWorker = 'serviceWorker' in navigator ? (offline.controlled ? 'Controls this page' : 'Available, does not control this page yet') : 'Unsupported'

  useEffect(() => {
    // iOS reports the old size during a rotation, so read again a moment later.
    let timer: ReturnType<typeof setTimeout>
    const refresh = () => {
      setEnv(readEnvironment())
      clearTimeout(timer)
      timer = setTimeout(() => setEnv(readEnvironment()), 400)
    }
    const events = ['resize', 'orientationchange', 'online', 'offline'] as const
    for (const e of events) window.addEventListener(e, refresh)
    return () => {
      clearTimeout(timer)
      for (const e of events) window.removeEventListener(e, refresh)
    }
  }, [])

  useEffect(() => {
    recordTest('environment', { status: 'pass', measurements: { ...env, serviceWorker, ...features } })
  }, [env, features, serviceWorker])

  return (
    <>
      <Step n="1.1" title="Your iPhone">
        <p className="muted">The browser can report a wrong model or version. Type them here. Look in Settings, General, About.</p>
        <label className="field">
          iPhone model
          <input value={lab.owner.iphoneModel} placeholder="iPhone 15" autoComplete="off" onChange={(e) => setOwnerInfo({ iphoneModel: e.target.value })} />
        </label>
        <label className="field">
          iOS version
          <input value={lab.owner.iosVersion} inputMode="decimal" autoComplete="off" onChange={(e) => setOwnerInfo({ iosVersion: e.target.value })} />
        </label>
      </Step>
      <Step n="1.2" title="Environment">
        <TestLine id="environment" />
        <Values
          rows={[
            ['Opened as', lab.context === 'standalone' ? 'Home Screen app' : 'Browser tab'],
            ['Screen', env.screen],
            ['Viewport', env.viewport],
            ['Device pixel ratio', env.devicePixelRatio],
            ['Orientation', env.orientation],
            ['Secure context', env.secureContext],
            ['Service worker', serviceWorker],
            ['Network state', env.online ? 'Online' : 'Offline'],
            ['User agent', env.userAgent],
          ]}
        />
        {!env.secureContext && <Note kind="error">This page is not secure. The camera needs an https address.</Note>}
      </Step>
      <Step n="1.3" title="Browser features">
        <Values rows={Object.entries(features).map(([name, value]) => [name, featureText(value)] as const)} />
        <p className="muted">"Available" means only that the feature exists. The tests below show if it works.</p>
      </Step>
    </>
  )
}
