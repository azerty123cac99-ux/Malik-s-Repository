/** All limits of the exposure analysis. Change them here only. */
export const EXPOSURE_CONFIG = {
  /** Width of the analysed image in pixels. Height follows the frame. */
  analysisWidth: 160,
  analysesPerSecond: 3,
  /** Luminance 0..255 at or below this value is "near black". */
  nearBlackMax: 8,
  /** Luminance 0..255 at or above this value is "near white". */
  nearWhiteMin: 247,
  /** A pixel is "clipped" if its brightest colour channel is at or above this value. */
  clippedChannelMin: 250,
  histogramBins: 64,
  /** Give up on one analysis in the worker after this time, and use the main thread. */
  workerTimeoutMs: 4000,
} as const

export interface ExposureConfig {
  nearBlackMax: number
  nearWhiteMin: number
  clippedChannelMin: number
  histogramBins: number
}
