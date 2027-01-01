import { exactError } from '../shared/errors'
import { Observable } from '../shared/observable'
import { readJson, writeJson } from '../shared/safeStorage'
import { SENSOR_CONFIG as C } from './config'
import { angleDifference, noise, postureOf, smoothUp, tiltFor, upVector, type Noise, type Posture, type Tilt, type UpVector } from './math'

export interface SensorSnapshot {
  status: 'idle' | 'asking' | 'waiting' | 'live' | 'no-data' | 'denied' | 'unsupported' | 'error'
  error: string | null
  posture: Posture | null
  raw: Tilt | null
  smoothed: Tilt | null
  /** Events per second in the last second. */
  hz: number | null
  /** "Set as level" offsets, one for each posture. */
  level: Partial<Record<Posture, Tilt>>
}

export interface StillResult {
  posture: Posture
  samples: number
  hz: number
  rawA: Noise
  rawB: Noise
  smoothA: Noise
  smoothB: Noise
}

/** The owner moved the phone. The test must be repeated, but nothing is broken. */
export class RepeatTest extends Error {}

type PermissionCapable = { requestPermission?: () => Promise<PermissionState> }
const LEVEL_KEY = 'camera-lab.level.v1'

function screenAngle(): number {
  const angle = typeof screen !== 'undefined' ? screen.orientation?.angle : undefined
  const legacy = (window as Window & { orientation?: number }).orientation
  return (((angle ?? legacy ?? 0) % 360) + 360) % 360
}

function loadLevel(): SensorSnapshot['level'] {
  const raw = readJson(LEVEL_KEY)
  const level: SensorSnapshot['level'] = {}
  if (typeof raw !== 'object' || raw === null) return level
  for (const p of ['portrait', 'landscape', 'down'] as const) {
    const t = (raw as Record<string, unknown>)[p] as Partial<Tilt> | undefined
    if (typeof t?.a === 'number' && typeof t.b === 'number') level[p] = { a: t.a, b: t.b }
  }
  return level
}

interface Sample {
  at: number
  posture: Posture
  raw: Tilt
  smooth: Tilt
}

class SensorService extends Observable<SensorSnapshot> {
  private smooth: UpVector | null = null
  private lastAt = 0
  private lastDisplay = 0
  private times: number[] = []
  private collectors = new Set<(sample: Sample) => void>()
  private noDataTimer: ReturnType<typeof setTimeout> | undefined

  constructor() {
    super({ status: 'idle', error: null, posture: null, raw: null, smoothed: null, hz: null, level: {} })
  }

  /** Call directly from a tap: iOS shows its permission question only then. */
  async start(): Promise<void> {
    if (['asking', 'waiting', 'live'].includes(this.getSnapshot().status)) return
    if (typeof DeviceOrientationEvent === 'undefined') {
      this.update({ status: 'unsupported', error: 'DeviceOrientationEvent is not available' })
      return
    }
    this.update({ status: 'asking', error: null, level: loadLevel() })
    try {
      const ask = (DeviceOrientationEvent as unknown as PermissionCapable).requestPermission
      if (ask) {
        const answer = await ask.call(DeviceOrientationEvent)
        if (answer !== 'granted') {
          this.update({ status: 'denied', error: `Permission answer: ${answer}` })
          return
        }
      }
    } catch (error) {
      this.update({ status: 'error', error: exactError(error) })
      return
    }
    this.smooth = null
    this.times = []
    window.addEventListener('deviceorientation', this.onEvent)
    this.update({ status: 'waiting' })
    this.watchForSilence()
  }

  stop(): void {
    window.removeEventListener('deviceorientation', this.onEvent)
    clearTimeout(this.noDataTimer)
    this.update({ status: 'idle', posture: null, raw: null, smoothed: null, hz: null })
  }

  onSample(listener: (sample: Sample) => void): () => void {
    this.collectors.add(listener)
    return () => this.collectors.delete(listener)
  }

  setLevel(): void {
    const { posture, smoothed, level } = this.getSnapshot()
    if (!posture || !smoothed) return
    const next = { ...level, [posture]: smoothed }
    writeJson(LEVEL_KEY, next)
    this.update({ level: next })
  }

  clearLevel(): void {
    writeJson(LEVEL_KEY, {})
    this.update({ level: {} })
  }

  /** Noise and update rate while the phone does not move. */
  async measureStill(): Promise<StillResult> {
    const samples: Sample[] = []
    const off = this.onSample((s) => samples.push(s))
    await new Promise((resolve) => setTimeout(resolve, C.stillTestMs))
    off()
    const first = samples[0]
    const last = samples.at(-1)
    if (!first || !last || samples.length < 10) throw new Error(`Only ${samples.length} sensor events in ${C.stillTestMs / 1000} s`)
    if (samples.some((s) => s.posture !== first.posture)) throw new RepeatTest('The phone changed its position. Hold it still and try again')
    return {
      posture: first.posture,
      samples: samples.length,
      hz: ((samples.length - 1) / (last.at - first.at)) * 1000,
      rawA: noise(samples.map((s) => s.raw.a))!,
      rawB: noise(samples.map((s) => s.raw.b))!,
      smoothA: noise(samples.map((s) => s.smooth.a))!,
      smoothB: noise(samples.map((s) => s.smooth.b))!,
    }
  }

  private watchForSilence(): void {
    clearTimeout(this.noDataTimer)
    this.noDataTimer = setTimeout(() => {
      // A hidden page gets no events. That is not a sensor fault.
      if (document.visibilityState !== 'visible') return this.watchForSilence()
      this.update({ status: 'no-data', error: `No sensor data in ${C.noEventMs / 1000} s`, raw: null, smoothed: null, hz: null })
    }, C.noEventMs)
  }

  private onEvent = (event: DeviceOrientationEvent): void => {
    // Browsers without a sensor can send one event with null values.
    if (event.beta === null || event.gamma === null) return
    const at = performance.now()
    const angle = screenAngle()
    const up = upVector(event.beta, event.gamma, angle)
    this.smooth = smoothUp(this.smooth, up, at - this.lastAt, C.smoothingMs)
    this.lastAt = at
    const posture = postureOf(this.smooth, angle, C.downPitchDeg)
    const sample: Sample = { at, posture, raw: tiltFor(posture, up), smooth: tiltFor(posture, this.smooth) }
    for (const collect of this.collectors) collect(sample)
    this.times.push(at)
    while (this.times[0]! < at - 1000) this.times.shift()
    if (at - this.lastDisplay < 1000 / C.displayHz) return
    this.lastDisplay = at
    this.watchForSilence()
    this.update({ status: 'live', error: null, posture, raw: sample.raw, smoothed: sample.smooth, hz: this.times.length })
  }
}

export const sensorService = new SensorService()

/** Smoothed value with the "Set as level" offset of this posture. */
export function calibrated(snapshot: SensorSnapshot): Tilt | null {
  const { posture, smoothed, level } = snapshot
  if (!posture || !smoothed) return null
  const offset = level[posture] ?? { a: 0, b: 0 }
  return { a: angleDifference(smoothed.a, offset.a), b: angleDifference(smoothed.b, offset.b) }
}
