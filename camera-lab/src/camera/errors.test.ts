import { describe, expect, it } from 'vitest'
import { mapCameraError } from './errors'

describe('mapCameraError', () => {
  it.each([
    ['NotAllowedError', 'denied'],
    ['NotFoundError', 'no-camera'],
    ['NotReadableError', 'busy'],
    ['OverconstrainedError', 'constraints'],
    ['SomethingNew', 'unknown'],
  ])('%s gives %s and keeps the exact text', (name, kind) => {
    const mapped = mapCameraError(new DOMException('text from browser', name))
    expect(mapped.kind).toBe(kind)
    expect(mapped.exact).toBe(`${name}: text from browser`)
  })

  it('reads an OverconstrainedError that is not an Error', () => {
    expect(mapCameraError({ name: 'OverconstrainedError', message: 'no', constraint: 'width' }).exact).toBe('OverconstrainedError: no (constraint: width)')
  })

  it('accepts values that are not objects', () => {
    expect(mapCameraError('bad')).toMatchObject({ kind: 'unknown', exact: 'bad' })
  })
})
