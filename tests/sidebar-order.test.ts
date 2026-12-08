import { expect, it } from 'vitest'
import { moveSidebarSection, normalizeSidebarOrder } from '../src/sidebar-order'

it('restores valid sidebar sections and fills in sections missing from saved sessions', () => {
  expect(normalizeSidebarOrder(undefined)).toEqual(['workspace', 'external', 'favorites', 'open'])
  expect(normalizeSidebarOrder(['open', 'favorites', 'open', 'old'])).toEqual(['open', 'favorites', 'workspace', 'external'])
})

it('moves whole sections in either direction and keeps unchanged orders stable', () => {
  const original = normalizeSidebarOrder(null)
  expect(moveSidebarSection(original, 'workspace', 'open', 'after')).toEqual(['external', 'favorites', 'open', 'workspace'])
  expect(moveSidebarSection(original, 'open', 'workspace', 'before')).toEqual(['open', 'workspace', 'external', 'favorites'])
  expect(moveSidebarSection(original, 'favorites', 'external', 'after')).toBe(original)
})
