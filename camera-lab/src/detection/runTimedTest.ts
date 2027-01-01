import { cameraService } from '../camera/cameraService'
import { detectionService } from './detectionService'
import { runTimedTestWith, type TimedTestOptions, type TimedTestResult } from './timedTest'
import { holdWakeLock } from './wakeLock'

/** The timed test with the real camera, detection and page. */
export function runTimedTest(options: TimedTestOptions): Promise<TimedTestResult> {
  return runTimedTestWith(
    {
      detection: detectionService,
      camera: cameraService,
      isHidden: () => document.visibilityState === 'hidden',
      onHidden(listener) {
        document.addEventListener('visibilitychange', listener)
        window.addEventListener('pagehide', listener)
        return () => {
          document.removeEventListener('visibilitychange', listener)
          window.removeEventListener('pagehide', listener)
        }
      },
      wakeLock: holdWakeLock,
      now: () => performance.now(),
      every(ms, tick) {
        const timer = setInterval(tick, ms)
        return () => clearInterval(timer)
      },
    },
    options,
  )
}
