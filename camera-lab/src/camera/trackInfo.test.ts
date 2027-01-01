import { expect, it } from 'vitest'
import { facingFromMode, toSafeRow } from './trackInfo'

it('removes camera IDs and keeps ranges and lists as text', () => {
  expect(toSafeRow({ deviceId: 'x', groupId: 'y', width: { min: 1, max: 4032 }, facingMode: ['user'], zoom: 1, torch: false })).toEqual({
    width: '1 to 4032',
    facingMode: 'user',
    zoom: 1,
    torch: false,
  })
})

it('reads the facing mode and never guesses', () => {
  expect([facingFromMode('user'), facingFromMode('environment'), facingFromMode(undefined)]).toEqual(['front', 'rear', null])
})
