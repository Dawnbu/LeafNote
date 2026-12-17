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
export function readingPosition(scroll: HTMLElement, source: string) {
  const article = scroll.querySelector('article')
  if (!article) return
  const { top, bottom } = scroll.getBoundingClientRect()
  function textPosition(node: Node, offset: number) {
    const block = node.parentElement?.closest<HTMLElement>('[data-source-line]')
    if (!block || !(node instanceof Text) || block.closest('.embedded')) return
    const first = Number(block.dataset.sourceLine)
    const prefix = node.data.slice(0, offset).split('\n')
    const line = first + prefix.length - 1
    const text = node.data.split('\n')[prefix.length - 1]
    const start = source.split(/\r\n?|\n/, line)[line - 1]?.indexOf(text) ?? -1
    return start < 0 ? { line: first } : { line, column: start + prefix.at(-1)!.length }
  }
  const selection = window.getSelection()
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null
  if (range && article.contains(range.startContainer)) {
    const rect = range.getClientRects()[0]
    if (rect && rect.bottom > top && rect.top < bottom) {
      const point = textPosition(range.startContainer, range.startOffset)
      if (point) return { ...point, editorTop: Math.max(0, rect.top - top) }
    }
  }
  // Use the first readable block, even after scrolling away from an outline or search hit.
  for (const node of article.querySelectorAll<HTMLElement>('[data-source-line]')) {
    const rect = node.getBoundingClientRect()
    if (rect.bottom <= top + 8 || !rect.height || node.closest('.embedded')) continue
    if (rect.top < top && node.matches('ul,ol,blockquote,table,thead,tbody')) continue
    if (rect.top < top) {
      const caret = document.caretPositionFromPoint?.(rect.left + 1, top + 12)
      if (caret && node.contains(caret.offsetNode)) {
        const point = textPosition(caret.offsetNode, caret.offset)
        if (point) return point
      }
    }
    return { line: Number(node.dataset.sourceLine) }
  }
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
