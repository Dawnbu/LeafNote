import { expect, it } from 'vitest'
import { moveSidebarSection, normalizeSidebarOrder } from '../src/sidebar-order'

it('restores valid sidebar sections and fills in sections missing from saved sessions', () => {
  expect(normalizeSidebarOrder(undefined)).toEqual(['open', 'workspace', 'external', 'favorites'])
  expect(normalizeSidebarOrder(['open', 'favorites', 'open', 'old'])).toEqual(['open', 'favorites', 'workspace', 'external'])
})

it('upgrades only the old default and respects later manual reordering', () => {
  const old = ['workspace', 'external', 'favorites', 'open']
  expect(normalizeSidebarOrder(old)).toEqual(['open', 'workspace', 'external', 'favorites'])
  expect(normalizeSidebarOrder(old, 2)).toEqual(old)
  const custom = ['workspace', 'open', 'external', 'favorites']
  expect(normalizeSidebarOrder(custom)).toEqual(custom)
})

it('moves whole sections in either direction and keeps unchanged orders stable', () => {
  const original = normalizeSidebarOrder(null)
  expect(moveSidebarSection(original, 'open', 'workspace', 'after')).toEqual(['workspace', 'open', 'external', 'favorites'])
  expect(moveSidebarSection(original, 'favorites', 'open', 'before')).toEqual(['favorites', 'open', 'workspace', 'external'])
  expect(moveSidebarSection(original, 'favorites', 'external', 'after')).toBe(original)
})
