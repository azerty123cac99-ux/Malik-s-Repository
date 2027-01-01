/** Direction "up" (away from the earth) in the axes of the screen: x right, y top, z out of the screen. */
export interface UpVector {
  x: number
  y: number
  z: number
}

export type Posture = 'portrait' | 'landscape' | 'down'

export interface Tilt {
  /**
   * Upright phone: roll, clockwise positive. Pointed down: left/right tilt from flat.
   * Degrees.
   */
  a: number
  /**
   * Upright phone: pitch of the rear camera, up positive, 0 = at the horizon.
   * Pointed down: front/back tilt from flat. Degrees.
   */
  b: number
}

const rad = Math.PI / 180
const deg = 180 / Math.PI
const clamp1 = (v: number) => Math.min(1, Math.max(-1, v))

/**
 * beta and gamma are the angles of DeviceOrientationEvent. Separate Euler angles jump near
 * an upright phone, so everything here uses the direction of gravity instead.
 */
export function upVector(beta: number, gamma: number, screenAngle: number): UpVector {
  const b = beta * rad
  const g = gamma * rad
  const dx = -Math.cos(b) * Math.sin(g)
  const dy = Math.sin(b)
  const dz = Math.cos(b) * Math.cos(g)
  const t = screenAngle * rad
  return { x: dx * Math.cos(t) - dy * Math.sin(t), y: dx * Math.sin(t) + dy * Math.cos(t), z: dz }
}

/** Pitch of the rear camera: 0 = horizon, -90 = straight down. */
export function cameraPitch(up: UpVector): number {
  return Math.asin(clamp1(-up.z)) * deg
}

export function uprightTilt(up: UpVector): Tilt {
  return { a: Math.atan2(-up.x, up.y) * deg, b: cameraPitch(up) }
}

export function flatTilt(up: UpVector): Tilt {
  return { a: Math.atan2(-up.x, up.z) * deg, b: Math.atan2(up.y, up.z) * deg }
}

export function postureOf(up: UpVector, screenAngle: number, downPitchDeg: number): Posture {
  if (cameraPitch(up) <= -downPitchDeg) return 'down'
  return Math.abs(screenAngle % 180) === 90 ? 'landscape' : 'portrait'
}

export function tiltFor(posture: Posture, up: UpVector): Tilt {
  return posture === 'down' ? flatTilt(up) : uprightTilt(up)
}

/** Filters the vector, not the angles, so that 179 to -179 degrees is no jump. */
export function smoothUp(previous: UpVector | null, next: UpVector, elapsedMs: number, timeConstantMs: number): UpVector {
  if (!previous || timeConstantMs <= 0) return next
  const k = 1 - Math.exp(-Math.max(0, elapsedMs) / timeConstantMs)
  const v = { x: previous.x + (next.x - previous.x) * k, y: previous.y + (next.y - previous.y) * k, z: previous.z + (next.z - previous.z) * k }
  const length = Math.hypot(v.x, v.y, v.z)
  return length > 1e-6 ? { x: v.x / length, y: v.y / length, z: v.z / length } : next
}

/** Difference of two angles in -180..180. */
export function angleDifference(a: number, b: number): number {
  return ((((a - b + 180) % 360) + 360) % 360) - 180
}

export interface Noise {
  /** Standard deviation in degrees. */
  sd: number
  /** Largest minus smallest value in degrees. */
  range: number
}

export function noise(values: readonly number[]): Noise | null {
  const first = values[0]
  if (first === undefined || values.length < 2) return null
  const d = values.map((v) => angleDifference(v, first))
  const mean = d.reduce((x, y) => x + y, 0) / d.length
  const sd = Math.sqrt(d.reduce((x, y) => x + (y - mean) ** 2, 0) / (d.length - 1))
  return { sd, range: Math.max(...d) - Math.min(...d) }
}
