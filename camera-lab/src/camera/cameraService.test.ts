import { describe, expect, it } from 'vitest'
import { buildConstraints, createCameraService, type CameraDeps } from './cameraService'

class FakeTrack extends EventTarget {
  readyState = 'live'
  muted = false
  stop() {
    this.readyState = 'ended'
  }
  getSettings() {
    return {}
  }
}

function setup(patch: Partial<CameraDeps> = {}) {
  const tracks: FakeTrack[] = []
  const calls: Array<{ resolve: () => void; reject: (e: unknown) => void }> = []
  const getUserMedia = () =>
    new Promise<MediaStream>((resolve, reject) => {
      calls.push({
        resolve: () => {
          const track = new FakeTrack()
          tracks.push(track)
          resolve({ getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream)
        },
        reject,
      })
    })
  const service = createCameraService({
    isSecure: () => true,
    media: () => ({ getUserMedia, enumerateDevices: async () => [] }),
    waitFirstFrame: async () => true,
    now: () => 0,
    ...patch,
  })
  service.attachVideo({ play: async () => {}, srcObject: null } as unknown as HTMLVideoElement)
  return { service, tracks, calls }
}
const flush = () => new Promise((r) => setTimeout(r, 0))
const live = (tracks: FakeTrack[]) => tracks.filter((t) => t.readyState === 'live').length
const rear = { facing: 'rear', profile: 'standard' } as const
const front = { facing: 'front', profile: 'high' } as const

describe('camera start and stop', () => {
  it('the latest start wins and no old track stays live', async () => {
    const { service, tracks, calls } = setup()
    const first = service.start(rear)
    const second = service.start(front)
    calls[0]!.resolve()
    expect((await first).error?.kind).toBe('superseded')
    await flush()
    calls[1]!.resolve()
    expect((await second).status).toBe('live')
    expect(service.getSnapshot().request).toEqual(front)
    expect(tracks).toHaveLength(2)
    expect(live(tracks)).toBe(1)
    expect(service.getTrack()).toBe(tracks[1])
  })

  it('only the last of many fast starts calls getUserMedia again', async () => {
    const { service, calls } = setup()
    const all = [service.start(rear), service.start(front), service.start(rear), service.start(front)]
    calls[0]!.resolve()
    await flush()
    expect(calls).toHaveLength(2)
    calls[1]!.resolve()
    expect((await Promise.all(all)).map((s) => s.status)).toEqual(['error', 'error', 'error', 'live'])
  })

  it('a stop during a start stops the late track', async () => {
    const { service, tracks, calls } = setup()
    const start = service.start(rear)
    void service.stop()
    calls[0]!.resolve()
    await start
    expect(live(tracks)).toBe(0)
    expect(service.getSnapshot().status).toBe('idle')
  })

  it('stop ends the track before it returns', async () => {
    const { service, tracks, calls } = setup()
    const start = service.start(rear)
    calls[0]!.resolve()
    await start
    void service.stop()
    expect(live(tracks)).toBe(0)
  })

  it('a late error of an old start does not replace the new state', async () => {
    const { service, calls } = setup()
    const first = service.start(rear)
    const second = service.start(rear)
    calls[0]!.reject(new DOMException('old', 'NotReadableError'))
    await first
    await flush()
    calls[1]!.resolve()
    await second
    expect(service.getSnapshot()).toMatchObject({ status: 'live', error: null })
  })

  it('follows mute, unmute and ended', async () => {
    const { service, tracks, calls } = setup()
    const start = service.start(rear)
    calls[0]!.resolve()
    await start
    tracks[0]!.dispatchEvent(new Event('mute'))
    expect(service.getSnapshot().status).toBe('muted')
    tracks[0]!.dispatchEvent(new Event('unmute'))
    expect(service.getSnapshot().status).toBe('live')
    tracks[0]!.dispatchEvent(new Event('ended'))
    expect(service.getSnapshot()).toMatchObject({ status: 'ended', needsRestart: true })
  })

  it('stops the track when no frame arrives', async () => {
    const { service, tracks, calls } = setup({ waitFirstFrame: async () => false })
    const start = service.start(rear)
    calls[0]!.resolve()
    expect((await start).error?.exact).toContain('No video frame')
    expect(live(tracks)).toBe(0)
  })

  it('reports an insecure page and a missing API', async () => {
    expect((await setup({ isSecure: () => false }).service.start(rear)).error?.kind).toBe('insecure')
    expect((await setup({ media: () => undefined }).service.start(rear)).error?.kind).toBe('unsupported')
  })
})

it('uses ideal constraints only', () => {
  const text = JSON.stringify([buildConstraints(rear), buildConstraints({ ...front, deviceId: 'abc' })])
  expect(text).toContain('"facingMode":{"ideal":"environment"}')
  expect(text).toContain('"deviceId":{"ideal":"abc"}')
  expect(text).not.toContain('exact')
})
