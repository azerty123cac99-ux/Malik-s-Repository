import { median, percentile, round } from '../diagnostics/stats'
import type { MeasurementRow } from '../shared/types'
import { REFERENCE_PER_SECOND } from './config'

export interface InferenceSample {
  inferenceMs: number
  roundTripMs: number | null
}

/** Numbers that belong to one period and come from other parts, for example the sensor rate. */
export type ExtraCounters = Record<string, number>

export interface PeriodStats {
  /** 1, 2, 3 ... */
  period: number
  seconds: number
  results: number
  perSecond: number | null
  medianMs: number | null
  p95Ms: number | null
  roundTripMedianMs: number | null
  dropped: number
  /** Increase of each extra counter in this period. */
  extra: ExtraCounters
}

export function periodStats(
  period: number,
  ms: number,
  samples: readonly InferenceSample[],
  dropped: number,
  extra: ExtraCounters = {},
): PeriodStats {
  const inference = samples.map((s) => s.inferenceMs)
  const roundTrip = samples.flatMap((s) => (s.roundTripMs === null ? [] : [s.roundTripMs]))
  return {
    period,
    seconds: round(ms / 1000) ?? 0,
    results: samples.length,
    perSecond: ms > 0 ? round((samples.length * 1000) / ms) : null,
    medianMs: round(median(inference)),
    p95Ms: round(percentile(inference, 95)),
    roundTripMedianMs: round(median(roundTrip)),
    dropped,
    extra,
  }
}

/** Sorts samples into periods. All times come from performance.now(). */
export class PeriodCollector {
  readonly closed: PeriodStats[] = []
  private readonly all: InferenceSample[] = []
  private allDropped = 0
  private samples: InferenceSample[] = []
  private dropped = 0
  private counters: ExtraCounters
  private readonly startMs: number
  private readonly periodMs: number
  private readonly getCounters: () => ExtraCounters

  constructor(startMs: number, periodMs: number, getCounters: () => ExtraCounters = () => ({})) {
    this.startMs = startMs
    this.periodMs = periodMs
    this.getCounters = getCounters
    this.counters = getCounters()
  }

  addResult(atMs: number, sample: InferenceSample): void {
    this.advance(atMs)
    this.samples.push(sample)
    this.all.push(sample)
  }

  addDropped(atMs: number): void {
    this.advance(atMs)
    this.dropped++
    this.allDropped++
  }

  /** Closes each period that ended before this time. */
  advance(atMs: number): void {
    while (atMs >= this.periodStart() + this.periodMs) this.closePeriod(this.periodMs)
  }

  /** Closes the last period. A rest of less than one second is not a period. */
  finish(atMs: number): PeriodStats[] {
    this.advance(atMs)
    const rest = atMs - this.periodStart()
    if (rest >= 1000) this.closePeriod(rest)
    return [...this.closed]
  }

  /** All samples of the test together. Extra counters stay per period. */
  total(atMs: number): PeriodStats {
    return periodStats(0, atMs - this.startMs, this.all, this.allDropped)
  }

  private periodStart(): number {
    return this.startMs + this.closed.length * this.periodMs
  }

  private closePeriod(ms: number): void {
    const now = this.getCounters()
    const extra = Object.fromEntries(Object.entries(now).map(([key, value]) => [key, value - (this.counters[key] ?? 0)]))
    this.closed.push(periodStats(this.closed.length + 1, ms, this.samples, this.dropped, extra))
    this.counters = now
    this.samples = []
    this.dropped = 0
  }
}

/** How much slower the last period is than the first one, in percent of the median. Shows heat. */
export function slowdownPercent(periods: readonly PeriodStats[]): number | null {
  const first = periods[0]?.medianMs
  const last = periods.at(-1)?.medianMs
  if (periods.length < 2 || !first || last === null || last === undefined) return null
  return round(((last - first) / first) * 100)
}

/** Flat rows for the report. */
export function periodRows(periods: readonly PeriodStats[]): MeasurementRow[] {
  return periods.map(({ extra, ...row }) => ({ ...row, ...extra }))
}

export function referenceText(perSecond: number | null): string {
  if (perSecond === null) return 'Not available'
  const side = perSecond >= REFERENCE_PER_SECOND ? 'at or above' : 'below'
  return `${side} the reference line of ${REFERENCE_PER_SECOND} per second (for comparison only)`
}
