import type { DetectedObject, NormalizedBox, NormalizedPoint } from '../shared/detectionData'

/** The parts of the MediaPipe results that are used here. */
export interface RawPoint {
  x: number
  y: number
  z: number
  visibility?: number
}
export interface RawDetection {
  categories: ReadonlyArray<{ score: number; index: number; categoryName: string }>
  boundingBox?: { originX: number; originY: number; width: number; height: number }
}

const clamp = (value: number) => Math.min(1, Math.max(0, value))

/** The face model has no visibility value: MediaPipe fills in 0, which would be false data. */
export function mapPoints(people: ReadonlyArray<ReadonlyArray<RawPoint>>, hasVisibility: boolean): NormalizedPoint[][] {
  return people.map((points) =>
    points.map(({ x, y, z, visibility }) => ({ x, y, z, visibility: hasVisibility ? (visibility ?? null) : null })),
  )
}

/** Pixel boxes of the model frame become 0..1, cut at the frame edge. */
export function mapObjects(detections: readonly RawDetection[], frameWidth: number, frameHeight: number): DetectedObject[] {
  const out: DetectedObject[] = []
  for (const { categories, boundingBox: b } of detections) {
    const best = categories[0]
    if (!best || !b) continue
    const x = clamp(b.originX / frameWidth)
    const y = clamp(b.originY / frameHeight)
    out.push({
      label: best.categoryName || `class ${best.index}`,
      score: best.score,
      box: {
        x,
        y,
        width: clamp((b.originX + b.width) / frameWidth) - x,
        height: clamp((b.originY + b.height) / frameHeight) - y,
      },
    })
  }
  return out
}

export function isInBox(point: { x: number; y: number }, box: NormalizedBox): boolean {
  return point.x >= box.x && point.x <= box.x + box.width && point.y >= box.y && point.y <= box.y + box.height
}
