import type { DisplayContext } from '../shared/types'

/** Home Screen apps report standalone in one of two ways. */
export function detectDisplayContext(): DisplayContext {
  const legacy = (navigator as Navigator & { standalone?: boolean }).standalone === true
  return legacy || matchMedia('(display-mode: standalone)').matches ? 'standalone' : 'safari'
}
