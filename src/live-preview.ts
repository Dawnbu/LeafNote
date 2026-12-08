import { EditorSelection, Prec, StateEffect, StateField, type EditorState, type Range } from '@codemirror/state'
import { Decoration, EditorView, keymap, WidgetType, type DecorationSet } from '@codemirror/view'
import type { PreviewBlock } from './markdown/engine'
import { hydrate, type WikiResolver } from './markdown/reader'
import type { Settings } from './state'

export interface PreviewContext { path: string; dark: boolean; settings: Settings; resolveWiki: WikiResolver }
interface Block { from: number; to: number; html: string }
interface PreviewState {
  blocks: Block[]
  context?: PreviewContext
  revealed: Block[]
  decorations: DecorationSet
  composing: boolean
}
export const showPreview = StateEffect.define<{ blocks: PreviewBlock[]; context: PreviewContext }>()
const composing = StateEffect.define<boolean>()
const cleanups = new WeakMap<HTMLElement, () => void>()

function selectBlock(view: EditorView, offset: number) {
  view.dispatch({ selection: EditorSelection.cursor(offset), scrollIntoView: true })
  view.focus()
}

class BlockWidget extends WidgetType {
  constructor(readonly html: string, readonly context: PreviewContext) { super() }

  eq(other: BlockWidget) {
    return other.html === this.html && other.context.path === this.context.path &&
      other.context.dark === this.context.dark &&
      other.context.settings.remoteImages === this.context.settings.remoteImages &&
      other.context.settings.language === this.context.settings.language &&
      other.context.settings.wrapCode === this.context.settings.wrapCode &&
      other.context.settings.lineNumbers === this.context.settings.lineNumbers
  }

  toDOM(view: EditorView) {
    const element = document.createElement('div')
    const { settings, path, dark, resolveWiki } = this.context
    element.className = 'markdown-body cm-live-block' + (settings.wrapCode ? ' wrap-code' : '') +
      (settings.lineNumbers ? ' number-code' : '')
    const controller = new AbortController()
    const urls: string[] = []
    cleanups.set(element, () => {
      controller.abort()
      for (const url of urls) URL.revokeObjectURL(url)
    })
    element.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return
      if (event.target instanceof HTMLElement && event.target.matches('.table-scroll') &&
          event.offsetY >= event.target.clientHeight) return
      event.preventDefault()
      selectBlock(view, view.posAtDOM(element))
    })
    element.addEventListener('click', (event) => event.preventDefault())
    void hydrate(element, this.html, path, { settings, dark, resolveWiki, urls, signal: controller.signal })
    return element
  }

  destroy(element: HTMLElement) { cleanups.get(element)?.() }
}

function revealedBlocks(state: EditorState, blocks: Block[]) {
  return blocks.filter((block) => state.selection.ranges.some((range) => range.from <= block.to && range.to >= block.from))
}

function decorationsFor(blocks: Block[], revealed: Block[], context?: PreviewContext) {
  if (!context) return Decoration.none
  const editable = new Set(revealed)
  const decorations: Range<Decoration>[] = blocks.flatMap((block) => editable.has(block) ? [] :
    [Decoration.replace({ block: true, widget: new BlockWidget(block.html, context) }).range(block.from, block.to)])
  return Decoration.set(decorations)
}

const previewField = StateField.define<PreviewState>({
  create: () => ({ blocks: [], decorations: Decoration.none, revealed: [], composing: false }),
  update(value, transaction) {
    let { blocks, context, composing: active } = value
    const { state, changes } = transaction
    if (transaction.docChanged) {
      blocks = blocks.flatMap((block) => {
        if (changes.touchesRange(Math.max(0, block.from - 1), Math.min(changes.length, block.to + 1))) return []
        return [{ ...block, from: changes.mapPos(block.from, 1), to: changes.mapPos(block.to, -1) }]
      })
    }
    for (const effect of transaction.effects) {
      if (effect.is(composing)) active = effect.value
      if (effect.is(showPreview) && !active) {
        context = effect.value.context
        let end = -1
        blocks = effect.value.blocks.flatMap((block) => {
          if (block.firstLine < 1 || block.firstLine > block.lastLine || block.lastLine > state.doc.lines) return []
          const from = state.doc.line(block.firstLine).from
          const to = state.doc.line(block.lastLine).to
          if (from <= end || from === to) return []
          end = to
          return [{ from, to, html: block.html }]
        })
      }
    }
    if (active) return { ...value, blocks, context, composing: active, decorations: value.decorations.map(changes) }
    const revealed = revealedBlocks(state, blocks)
    if (blocks === value.blocks && context === value.context && active === value.composing &&
        revealed.length === value.revealed.length && revealed.every((block, index) => block === value.revealed[index])) return value
    return { blocks, context, composing: active, revealed, decorations: decorationsFor(blocks, revealed, context) }
  },
  provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
})

function moveIntoBlock(view: EditorView, direction: -1 | 1) {
  const state = view.state
  if (!state.selection.main.empty || view.composing) return false
  const line = state.doc.lineAt(state.selection.main.head)
  const next = line.number + direction
  if (next < 1 || next > state.doc.lines) return false
  const destination = state.doc.line(next)
  const value = state.field(previewField)
  const block = value.blocks.find((block) => block.from <= destination.from && block.to >= destination.to)
  if (!block || value.revealed.includes(block)) return false
  selectBlock(view, destination.from + Math.min(state.selection.main.head - line.from, destination.length))
  return true
}

export const livePreview = [
  previewField,
  Prec.highest(keymap.of([
    { key: 'ArrowDown', run: (view) => moveIntoBlock(view, 1) },
    { key: 'ArrowUp', run: (view) => moveIntoBlock(view, -1) },
  ])),
  EditorView.domEventHandlers({
    compositionstart(_event, view) { view.dispatch({ effects: composing.of(true) }) },
    compositionend(_event, view) {
      // Let CodeMirror finish the native composition transaction before replacing any blocks.
      setTimeout(() => {
        if (view.state.field(previewField, false)) view.dispatch({ effects: composing.of(false) })
        view.dom.dispatchEvent(new Event('leafnote-composition-finished'))
      })
    },
  }),
]
