/** Scales the longest side down to the limit. Never makes a frame larger. */
export function targetFrameSize(width: number, height: number, longest: number): { width: number; height: number } | null {
  if (!(width > 0 && height > 0)) return null
  const scale = Math.min(1, longest / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/**
 * Lets one frame at a time through.
 * "Dropped" means: a new camera frame that reached the preview but never went to the model,
 * because an older frame was still in work or the page was too busy. Dropped frames are not queued.
 */
export class FrameGate {
  private busy = false
  private lastPresented: number | null = null

  /** Call when a run starts, so that frames from before the run are not counted. */
  restart(): void {
    this.lastPresented = null
  }

  /** presentedFrames is the browser counter; it also shows frames that gave no callback. */
  offer(presentedFrames: number | null): { send: boolean; dropped: number } {
    let missed = 0
    if (presentedFrames !== null) {
      const step = this.lastPresented === null ? 1 : presentedFrames - this.lastPresented
      // A very large or negative step means that the counter restarted.
      if (step > 1 && step < 1000) missed = step - 1
      this.lastPresented = presentedFrames
    }
    if (this.busy) return { send: false, dropped: missed + 1 }
    this.busy = true
    return { send: true, dropped: missed }
  }

  done(): void {
    this.busy = false
  }
}

/** MediaPipe needs strictly increasing timestamps in VIDEO mode. */
export function nextTimestamp(previous: number, now: number): number {
  return now > previous ? now : previous + 1
}
