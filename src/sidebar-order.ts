export const sidebarSections = ['open', 'workspace', 'recent', 'favorites', 'external'] as const
export type SidebarSection = typeof sidebarSections[number]

export function isSidebarSection(value: unknown): value is SidebarSection {
  return sidebarSections.some((section) => section === value)
}

export function normalizeSidebarOrder(value: unknown, version = 1): SidebarSection[] {
  const saved = Array.isArray(value) ? value.filter(isSidebarSection) : []
  if (version === 1 && saved.join() === 'workspace,external,favorites,open') return [...sidebarSections]
  return [...new Set([...saved, ...sidebarSections])]
}

export function moveSidebarSection(order: SidebarSection[], source: SidebarSection,
  target: SidebarSection, side: 'before' | 'after') {
  if (source === target || !order.includes(source) || !order.includes(target)) return order
  const next = order.filter((item) => item !== source)
  next.splice(next.indexOf(target) + (side === 'after' ? 1 : 0), 0, source)
  return next.every((item, index) => item === order[index]) ? order : next
}
