import { describe, expect, it } from 'vitest'
import { angleDifference, cameraPitch, flatTilt, noise, postureOf, smoothUp, uprightTilt, upVector } from './math'

const near = (t: { a: number; b: number }, a: number, b: number) => {
  expect(t.a).toBeCloseTo(a, 5)
  expect(t.b).toBeCloseTo(b, 5)
}

describe('upright phone', () => {
  it('is level in portrait at beta 90', () => near(uprightTilt(upVector(90, 0, 0)), 0, 0))

  it('gives pitch: camera up is positive, camera down is negative', () => {
    expect(cameraPitch(upVector(100, 0, 0))).toBeCloseTo(10, 5)
    expect(cameraPitch(upVector(80, 0, 0))).toBeCloseTo(-10, 5)
    expect(cameraPitch(upVector(0, 0, 0))).toBeCloseTo(-90, 5)
  })

  it('is level in both landscape directions', () => {
    // Turned left (screen angle 90): the right edge of the phone is up, gamma -90.
    near(uprightTilt(upVector(0, -90, 90)), 0, 0)
    // Turned right (screen angle 270): the left edge is up, gamma 90.
    near(uprightTilt(upVector(0, 90, 270)), 0, 0)
  })

  it('gives clockwise roll as positive', () => {
    // A phone turned 90 degrees clockwise, with the screen still locked in portrait, has its left edge up.
    expect(uprightTilt(upVector(0, 90, 0)).a).toBeCloseTo(90, 5)
  })
})

describe('phone pointed down', () => {
  it('is flat at beta 0, gamma 0', () => {
    near(flatTilt(upVector(0, 0, 0)), 0, 0)
    expect(postureOf(upVector(5, 5, 0), 0, 60)).toBe('down')
  })
  it('shows small tilts on two axes', () => {
    const t = flatTilt(upVector(3, 2, 0))
    expect(t.a).toBeCloseTo(2, 1)
    expect(t.b).toBeCloseTo(3, 1)
  })
})

it('uses the screen angle for portrait and landscape', () => {
  expect(postureOf(upVector(90, 0, 0), 0, 60)).toBe('portrait')
  expect(postureOf(upVector(0, -90, 90), 90, 60)).toBe('landscape')
  expect(postureOf(upVector(0, 90, 270), 270, 60)).toBe('landscape')
})

it('smooths towards the new value and keeps length 1', () => {
  const a = { x: 0, y: 1, z: 0 }
  const b = { x: 1, y: 0, z: 0 }
  expect(smoothUp(null, b, 16, 200)).toEqual(b)
  const s = smoothUp(a, b, 200, 200)
  expect(Math.hypot(s.x, s.y, s.z)).toBeCloseTo(1, 9)
  expect(s.x).toBeGreaterThan(s.y)
  expect(smoothUp(a, b, 0, 200)).toEqual(a)
})

it('measures noise across the 180 degree jump', () => {
  expect(angleDifference(-179, 179)).toBe(2)
  const n = noise([179, -179, 179, -179])!
  expect(n.range).toBe(2)
  expect(n.sd).toBeCloseTo(1.1547, 3)
  expect(noise([1])).toBeNull()
})
