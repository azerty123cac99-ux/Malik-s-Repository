export const SENSOR_CONFIG = {
  /** Time constant of the smoothing filter. Larger = calmer but slower. */
  smoothingMs: 200,
  /** Beyond this camera tilt, roll has no stable meaning. Left/right tilt is shown instead. */
  downPitchDeg: 60,
  /** Duration of the "hold still" measurement. */
  stillTestMs: 5000,
  /** No usable event in this time means: no data. */
  noEventMs: 3000,
  /** Times per second that the numbers on the screen change. */
  displayHz: 5,
} as const
