import { describe, expect, it } from 'vitest'
import { createPreviewTransform, type PreviewGeometry } from './previewTransform'

const base: PreviewGeometry = { videoWidth: 400, videoHeight: 300, boxWidth: 300, boxHeight: 300, fit: 'cover', mirrored: false }
const t = (patch: Partial<PreviewGeometry>) => createPreviewTransform({ ...base, ...patch })!

describe('createPreviewTransform', () => {
  it('keeps the centre in the centre for each fit and mirror', () => {
    for (const fit of ['cover', 'contain'] as const)
      for (const mirrored of [true, false]) expect(t({ fit, mirrored }).toBox({ x: 0.5, y: 0.5 })).toEqual({ x: 150, y: 150 })
  })

  it('crops the sides with cover (landscape frame in a square box)', () => {
    expect(t({}).toBox({ x: 0, y: 0 })).toEqual({ x: -50, y: 0 })
    expect(t({}).toBox({ x: 1, y: 1 })).toEqual({ x: 350, y: 300 })
  })

  it('adds bars with contain', () => {
    expect(t({ fit: 'contain' }).toBox({ x: 0, y: 0 })).toEqual({ x: 0, y: 37.5 })
    expect(t({ fit: 'contain' }).toBox({ x: 1, y: 1 })).toEqual({ x: 300, y: 262.5 })
  })

  it('crops top and bottom for a portrait frame in a landscape box', () => {
    const p = t({ videoWidth: 300, videoHeight: 400, boxWidth: 600, boxHeight: 400 })
    expect(p.scale).toBe(2)
    expect(p.toBox({ x: 0, y: 0 })).toEqual({ x: 0, y: -200 })
  })

  it('mirrors around the box centre, after the crop', () => {
    expect(t({ mirrored: true }).toBox({ x: 0.25, y: 0.5 })).toEqual({ x: 250 - 0, y: 150 })
    expect(t({ mirrored: false }).toBox({ x: 0.25, y: 0.5 })).toEqual({ x: 50, y: 150 })
  })

  it('gives null before the video has a size', () => {
    expect(createPreviewTransform({ ...base, videoWidth: 0 })).toBeNull()
    expect(createPreviewTransform({ ...base, boxHeight: 0 })).toBeNull()
  })
})
