import { expect, it } from 'vitest'
import { moveSidebarSection, normalizeSidebarOrder } from '../src/sidebar-order'

it('restores valid sidebar sections and fills in sections missing from saved sessions', () => {
  expect(normalizeSidebarOrder(undefined)).toEqual(['open', 'workspace', 'recent', 'favorites', 'external'])
  expect(normalizeSidebarOrder(['open', 'favorites', 'open', 'old'])).toEqual(['open', 'favorites', 'workspace', 'recent', 'external'])
})

it('upgrades only the old default and respects later manual reordering', () => {
  const old = ['workspace', 'external', 'favorites', 'open']
  expect(normalizeSidebarOrder(old)).toEqual(['open', 'workspace', 'recent', 'favorites', 'external'])
  expect(normalizeSidebarOrder(old, 2)).toEqual([...old, 'recent'])
  const custom = ['workspace', 'open', 'external', 'favorites']
  expect(normalizeSidebarOrder(custom)).toEqual([...custom, 'recent'])
})

it('moves whole sections in either direction and keeps unchanged orders stable', () => {
  const original = normalizeSidebarOrder(null)
  expect(moveSidebarSection(original, 'open', 'workspace', 'after')).toEqual(['workspace', 'open', 'recent', 'favorites', 'external'])
  expect(moveSidebarSection(original, 'favorites', 'open', 'before')).toEqual(['favorites', 'open', 'workspace', 'recent', 'external'])
  expect(moveSidebarSection(original, 'favorites', 'recent', 'after')).toBe(original)
})
