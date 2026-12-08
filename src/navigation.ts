import type { Heading } from './markdown/engine'
export interface Branch extends Heading { children: Branch[] }
export function outlineTree(headings: Heading[]) {
  const roots: Branch[] = []
  const group: Branch[] = []
  for (const heading of headings) {
    const branch = { ...heading, children: [] }
    while (group.length && group.at(-1)!.level >= heading.level) group.pop()
    const parent = group.at(-1)
    if (parent) parent.children.push(branch)
    else roots.push(branch)
    group.push(branch)
  }
  return roots
}
export function sourceNode(root: HTMLElement, line: number) {
  const nodes = Array.from(root.querySelectorAll<HTMLElement>('[data-source-line]'))
    .filter((node) => !node.closest('.embedded'))
  let best: HTMLElement | undefined
  let bestLine = -1
  for (const node of nodes) {
    const at = Number(node.dataset.sourceLine)
    if (at <= line && at > bestLine) { best = node; bestLine = at }
  }
  return best
}
export function searchRanges(root: HTMLElement, query: string) {
  const matches: Range[] = []
  if (!query.trim()) return matches
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => node.parentElement?.closest('button, svg, .katex-mathml') ?
      NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  })
  let node: Node | null
  while ((node = walker.nextNode())) {
    const text = node.textContent ?? ''
    const regex = new RegExp(query.replace(/[.*+?^\${}()|[\]\\]/g, '\\$&'), 'giu')
    for (const hit of text.matchAll(regex)) {
      const range = new Range()
      range.setStart(node, hit.index)
      range.setEnd(node, hit.index + hit[0].length)
      matches.push(range)
      if (matches.length >= 10000) return matches
    }
  }
  return matches
}
