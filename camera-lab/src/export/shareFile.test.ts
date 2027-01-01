import { expect, it } from 'vitest'
import { fileName, prepareFile, shareErrorOutcome } from './shareFile'

it('makes a name with the correct type', () => {
  const now = new Date('2030-01-02T03:04:05Z')
  expect(fileName('image/jpeg', false, now)).toBe('camera-lab-2030-01-02-03-04-05.jpg')
  expect(fileName('image/heic', true, now)).toBe('camera-lab-2030-01-02-03-04-05-mirrored.heic')
})

it('the file has the same bytes as the blob', async () => {
  const blob = new Blob(['abc'], { type: 'image/jpeg' })
  const file = prepareFile(blob, false)
  expect(await file.text()).toBe('abc')
  expect(file.type).toBe('image/jpeg')
})

it('a closed share sheet is a cancel, other errors stay exact', () => {
  expect(shareErrorOutcome(new DOMException('closed', 'AbortError'))).toEqual({ kind: 'cancelled' })
  expect(shareErrorOutcome(new DOMException('no tap', 'NotAllowedError'))).toEqual({ kind: 'error', exact: 'NotAllowedError: no tap' })
})
