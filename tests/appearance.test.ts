import { expect, it } from 'vitest'
import { defaults, validateSettings } from '../src/state'

it('migrates the original paper theme without overwriting typography preferences', () => {
  expect(validateSettings({ theme: 'paper', fontSize: 16, fontFamily: 'Georgia', layout: 'wide' })).toMatchObject({
    theme: 'light', lightPaper: 'sepia', darkPaper: 'ink', fontSize: 16, fontFamily: 'Georgia', layout: 'wide',
  })
})

it('keeps light and dark paper choices separate', () => {
  expect(validateSettings({ lightPaper: 'coal', darkPaper: 'white' })).toEqual(defaults)
  expect(validateSettings({ theme: 'system', lightPaper: 'sepia', darkPaper: 'coal' })).toMatchObject({
    theme: 'system', lightPaper: 'sepia', darkPaper: 'coal',
  })
})
