import { expect, it } from 'vitest'
import { createPreviewTransform, type PreviewGeometry } from './previewTransform'
import { boxToImage } from './tapPoint'

const base: PreviewGeometry = { videoWidth: 400, videoHeight: 300, boxWidth: 300, boxHeight: 300, fit: 'cover', mirrored: false }

it('is the inverse of the preview transform for each fit and mirror', () => {
  for (const fit of ['cover', 'contain'] as const)
    for (const mirrored of [false, true]) {
      const g = { ...base, fit, mirrored }
      const back = boxToImage(g, createPreviewTransform(g)!.toBox({ x: 0.3, y: 0.8 }))!
      expect(back.x).toBeCloseTo(0.3)
      expect(back.y).toBeCloseTo(0.8)
    }
})

it('gives the non-mirrored coordinate for a mirrored preview', () => {
  expect(boxToImage({ ...base, fit: 'contain', mirrored: true }, { x: 0, y: 150 })).toEqual({ x: 1, y: 0.5 })
})

it('a tap on the bars or outside the box gives null', () => {
  expect(boxToImage({ ...base, fit: 'contain' }, { x: 150, y: 10 })).toBeNull()
  expect(boxToImage(base, { x: -1, y: 10 })).toBeNull()
  expect(boxToImage({ ...base, videoWidth: 0 }, { x: 1, y: 1 })).toBeNull()
})
