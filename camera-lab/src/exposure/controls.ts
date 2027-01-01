import type { Scalar } from '../shared/types'

/**
 * Camera controls that a browser can expose. The list is only what we look for:
 * the track decides what exists.
 */
export const CONTROL_NAMES = [
  'exposureMode',
  'exposureCompensation',
  'exposureTime',
  'iso',
  'whiteBalanceMode',
  'colorTemperature',
  'focusMode',
  'focusDistance',
  'zoom',
  'torch',
] as const
export type ControlName = (typeof CONTROL_NAMES)[number]

export interface ControlPlan {
  name: ControlName
  /** Readable capability, or null if the track does not expose it. */
  capability: string | null
  current: Scalar
  /** Values to try. Empty if absent, or if there is only one possible value. */
  targets: Array<string | number | boolean>
  /** Allowed difference for numbers. */
  tolerance: number
}

const isRange = (c: unknown): c is { min: number; max: number; step?: number } =>
  typeof c === 'object' && c !== null && typeof (c as { min?: unknown }).min === 'number' && typeof (c as { max?: unknown }).max === 'number'

const asScalar = (v: unknown): Scalar => (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? v : null)

function planOne(name: ControlName, capability: unknown, currentRaw: unknown): ControlPlan {
  const current = asScalar(currentRaw)
  const plan: ControlPlan = { name, capability: null, current, targets: [], tolerance: 0 }
  if (isRange(capability)) {
    const { min, max } = capability
    const step = capability.step ?? 0
    plan.capability = `${min} to ${max}${step > 0 ? `, step ${step}` : ''}`
    if (max <= min) return plan
    // For zoom, a small change is enough to prove the control. Large ranges can be digital zoom.
    let target = name === 'zoom' ? Math.min(max, Math.max(min, 1) * 2) : min + (max - min) * 0.5
    if (step > 0) target = Math.min(max, min + Math.round((target - min) / step) * step)
    if (target === current) target = target === max ? min : max
    plan.targets = [target]
    plan.tolerance = Math.max(step, Math.abs(target - (typeof current === 'number' ? current : min)) * 0.05)
  } else if (Array.isArray(capability)) {
    const values = capability.filter((v): v is string | boolean => typeof v === 'string' || typeof v === 'boolean')
    if (values.length === 0) return plan
    plan.capability = values.map(String).join(', ')
    plan.targets = values.filter((v) => v !== current)
  } else if (typeof capability === 'boolean') {
    if (!capability) return plan
    plan.capability = 'on, off'
    plan.targets = [current !== true]
  }
  return plan
}

export function planControls(capabilities: object, settings: object): ControlPlan[] {
  const caps = capabilities as Record<string, unknown>
  const now = settings as Record<string, unknown>
  return CONTROL_NAMES.map((name) => planOne(name, caps[name], now[name]))
}

/** True only if the track reports the requested value. */
export function readBackMatches(target: string | number | boolean, readBack: unknown, tolerance: number): boolean {
  if (typeof target === 'number') return typeof readBack === 'number' && Math.abs(readBack - target) <= tolerance
  return readBack === target
}
