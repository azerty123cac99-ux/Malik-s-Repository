import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { addHosts, connections } from './diagnostics/connections'
import { installPhotoComparison } from './exposure/photoCompare'
import { watchExternalRequests } from './shared/externalWatch'
import './styles.css'
import { App } from './ui/App'

watchExternalRequests(window, ({ kind, host }) => {
  const now = connections.getSnapshot()
  connections.update(kind === 'csp' ? { pageCspEvents: now.pageCspEvents + 1 } : { pageExternalAttempts: now.pageExternalAttempts + 1 })
  addHosts([host])
})

installPhotoComparison()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
