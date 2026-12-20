import { useEffect, useRef } from 'react'
import { basicSetup } from 'codemirror'
import { Annotation, Compartment, EditorState, Prec } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { markdown } from '@codemirror/lang-markdown'
import { openSearchPanel } from '@codemirror/search'
import { useApp, type Document } from './state'
import { locales } from './i18n'
import { livePreview, showPreview, type PreviewContext } from './live-preview'
import type { PreviewBlock } from './markdown/engine'

export function restoreLineEndings(original: string, normalized: string) {
  const breaks = original.match(/\r\n|\r|\n/g) ?? []
  const oldLines = original.split(/\r\n|\r|\n/)
  const newLines = normalized.split('\n')
  const fallback = breaks.filter((x) => x === '\r\n').length > breaks.length / 2 ? '\r\n' :
    breaks.length && breaks.every((x) => x === '\r') ? '\r' : '\n'
  let left = 0
  let right = 0
  while (left < oldLines.length && left < newLines.length && oldLines[left] === newLines[left]) left++
  while (right < oldLines.length - left && right < newLines.length - left &&
    oldLines[oldLines.length - right - 1] === newLines[newLines.length - right - 1]) right++
  return newLines.map((line, index) => {
    if (index === newLines.length - 1) return line
    const old = index < left ? index : index >= newLines.length - right ? oldLines.length - (newLines.length - index) :
      oldLines.length === newLines.length ? index : -1
    return line + (breaks[old] ?? fallback)
  }).join('')
}

export default function Editor({ doc, dark, line, column = 0, margin = 32, change, save, live, preview, locked }: {
  doc: Document; dark: boolean; line?: number; column?: number; margin?: number
  change: (draft: string) => void; save: () => void
  live: boolean; preview?: { source: string; blocks: PreviewBlock[]; context: PreviewContext }; locked: boolean
}) {
  const container = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView>(null)
  const liveExtension = useRef(new Compartment())
  const languageExtension = useRef(new Compartment())
  const phrases = useApp(s => locales[s.settings.language].phrases)
  const themeExtension = useRef(new Compartment())
  const editableExtension = useRef(new Compartment())
  const current = useRef({ doc, change, save, dark, live, preview, locked })
  current.current = { doc, change, save, dark, live, preview, locked }
  const path = doc.path
  function syncPreview(editor: EditorView) {
    const { doc, preview, live } = current.current
    if (!live || !preview || editor.composing || preview.source !== doc.draft ||
        doc.draft.replace(/\r\n?/g, '\n') !== editor.state.doc.toString()) return
    editor.dispatch({ effects: showPreview.of(preview) })
  }
  useEffect(() => {
    const { doc, dark, live, locked } = current.current
    const initial = EditorState.create({
      doc: doc.draft.replace(/\r\n?/g, '\n'),
      extensions: [basicSetup, markdown(), EditorView.lineWrapping,
        languageExtension.current.of(EditorState.phrases.of(phrases)),
        themeExtension.current.of(EditorView.theme({}, { dark })),
        editableExtension.current.of(EditorState.readOnly.of(locked)),
        liveExtension.current.of(live ? livePreview : []),
        Prec.highest(keymap.of([{ key: 'Mod-s', run: () => { current.current.save(); return true } },
          { key: 'Mod-f', run: openSearchPanel }])),
        EditorView.updateListener.of((event) => {
          if (event.docChanged && !event.transactions.some((tr) => tr.annotation(EditorViewExternal))) {
            const { doc: original, change } = current.current
            const draft = restoreLineEndings(original.draft, event.state.doc.toString())
            current.current.doc = { ...original, draft }
            change(draft)
          }
        }),
      ],
    })
    const editor = new EditorView({
      parent: container.current!,
      state: initial,
    })
    view.current = editor
    const finished = () => syncPreview(editor)
    editor.dom.addEventListener('leafnote-composition-finished', finished)
    editor.focus()
    return () => { editor.dom.removeEventListener('leafnote-composition-finished', finished); editor.destroy(); view.current = null }
  }, [path])
  useEffect(() => {
    view.current?.dispatch({ effects: languageExtension.current.reconfigure(EditorState.phrases.of(phrases)) })
  }, [phrases])
  useEffect(() => {
    view.current?.dispatch({ effects: themeExtension.current.reconfigure(EditorView.theme({}, { dark })) })
  }, [dark])
  useEffect(() => {
    view.current?.dispatch({ effects: editableExtension.current.reconfigure(EditorState.readOnly.of(locked)) })
  }, [locked])
  useEffect(() => {
    view.current?.dispatch({ effects: liveExtension.current.reconfigure(live ? livePreview : []) })
  }, [live])
  useEffect(() => {
    const editor = view.current
    const content = doc.draft.replace(/\r\n?/g, '\n')
    if (editor && editor.state.doc.toString() !== content) {
      editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: content }, annotations: EditorViewExternal.of(true) })
    }
  }, [doc.draft])
  useEffect(() => {
    if (view.current) syncPreview(view.current)
  }, [live, preview, doc.draft])
  useEffect(() => {
    const editor = view.current
    if (line && editor) {
      const row = editor.state.doc.line(Math.min(line, editor.state.doc.lines))
      const anchor = row.from + Math.min(column, row.length)
      editor.dispatch({ selection: { anchor }, effects: EditorView.scrollIntoView(anchor, { y: 'start', yMargin: margin }) })
    }
  }, [line, column, margin, path])
  return <div className="editor" ref={container}/>
}

const EditorViewExternal = Annotation.define<boolean>()
