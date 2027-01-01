import type { ExposureConfig } from './config'

/** Image analysis on 8-bit RGBA pixels. Pure functions, no AI. */
export interface ExposureStats {
  /** Number of pixels in each luminance bin, dark to bright. */
  histogram: number[]
  /** 0..255 */
  mean: number
  nearBlackPct: number
  nearWhitePct: number
  /** Pixels with at least one channel at the top of its range. */
  clippedPct: number
  width: number
  height: number
}

/** Rec. 709 weights on the gamma-coded values, as a camera histogram does. */
function luma(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function analyzeRgba(data: Uint8ClampedArray, width: number, height: number, config: ExposureConfig): ExposureStats {
  const pixels = width * height
  if (pixels <= 0 || data.length !== pixels * 4) throw new RangeError('Pixel data does not match the image size')
  const histogram = Array.from({ length: config.histogramBins }, () => 0)
  let sum = 0
  let black = 0
  let white = 0
  let clipped = 0
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]!
    const g = data[i + 1]!
    const b = data[i + 2]!
    const y = luma(r, g, b)
    sum += y
    if (y <= config.nearBlackMax) black++
    if (y >= config.nearWhiteMin) white++
    if (Math.max(r, g, b) >= config.clippedChannelMin) clipped++
    const bin = Math.min(config.histogramBins - 1, Math.floor((y / 256) * config.histogramBins))
    histogram[bin]!++
  }
  const pct = (n: number) => (n / pixels) * 100
  return { histogram, mean: sum / pixels, nearBlackPct: pct(black), nearWhitePct: pct(white), clippedPct: pct(clipped), width, height }
}

/** RGBA mask: opaque red where a highlight is clipped, transparent elsewhere. */
export function clippedMask(data: Uint8ClampedArray, config: Pick<ExposureConfig, 'clippedChannelMin'>): Uint8ClampedArray<ArrayBuffer> {
  const mask = new Uint8ClampedArray(data.length)
  for (let i = 0; i < data.length; i += 4) {
    if (Math.max(data[i]!, data[i + 1]!, data[i + 2]!) < config.clippedChannelMin) continue
    mask[i] = 255
    mask[i + 1] = 40
    mask[i + 2] = 40
    mask[i + 3] = 255
  }
  return mask
}

export interface ExposureDifference {
  /** Photo minus live frame. */
  mean: number
  nearBlackPct: number
  nearWhitePct: number
  clippedPct: number
  /** 1 = same luminance distribution, 0 = no overlap. */
  histogramOverlap: number
}

export function compareExposure(live: ExposureStats, photo: ExposureStats): ExposureDifference {
  if (live.histogram.length !== photo.histogram.length) throw new RangeError('Histograms have different sizes')
  const total = (h: number[]) => h.reduce((a, b) => a + b, 0)
  const liveTotal = total(live.histogram)
  const photoTotal = total(photo.histogram)
  const histogramOverlap = live.histogram.reduce((acc, n, i) => acc + Math.min(n / liveTotal, photo.histogram[i]! / photoTotal), 0)
  return {
    mean: photo.mean - live.mean,
    nearBlackPct: photo.nearBlackPct - live.nearBlackPct,
    nearWhitePct: photo.nearWhitePct - live.nearWhitePct,
    clippedPct: photo.clippedPct - live.clippedPct,
    histogramOverlap,
  }
}

export function analysisSize(width: number, height: number, targetWidth: number): { width: number; height: number } | null {
  if (!(width > 0 && height > 0)) return null
  const w = Math.min(targetWidth, Math.round(width))
  return { width: w, height: Math.max(1, Math.round((height / width) * w)) }
}
