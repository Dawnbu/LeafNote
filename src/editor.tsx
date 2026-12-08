import { useEffect, useRef } from 'react'
import { basicSetup } from 'codemirror'
import { EditorState } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { markdown } from '@codemirror/lang-markdown'
import { openSearchPanel } from '@codemirror/search'
import type { Document } from './state'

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

export default function Editor({ doc, dark, line, change, save }: {
  doc: Document; dark: boolean; line?: number; change: (draft: string) => void; save: () => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView>(null)
  const current = useRef({ doc, change, save })
  current.current = { doc, change, save }
  const path = doc.path
  useEffect(() => {
    const editor = new EditorView({
      parent: container.current!,
      state: EditorState.create({
        doc: current.current.doc.draft.replace(/\r\n?/g, '\n'),
        extensions: [basicSetup, markdown(), EditorView.lineWrapping, EditorView.theme({}, { dark }),
          keymap.of([{ key: 'Mod-s', run: () => { current.current.save(); return true } },
            { key: 'Mod-f', run: openSearchPanel }]),
          EditorView.updateListener.of((event) => {
            if (event.docChanged && !event.transactions.some((tr) => tr.annotation(EditorViewExternal))) {
              const { doc: original, change } = current.current
              change(restoreLineEndings(original.draft, event.state.doc.toString()))
            }
          }),
        ],
      }),
    })
    view.current = editor
    return () => { editor.destroy(); view.current = null }
  }, [path, dark])
  useEffect(() => {
    const editor = view.current
    const content = doc.draft.replace(/\r\n?/g, '\n')
    if (editor && editor.state.doc.toString() !== content) {
      editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: content }, annotations: EditorViewExternal.of(true) })
    }
  }, [doc.draft])
  useEffect(() => {
    const editor = view.current
    if (line && editor) {
      const from = editor.state.doc.line(Math.min(line, editor.state.doc.lines)).from
      editor.dispatch({ selection: { anchor: from }, scrollIntoView: true })
    }
  }, [line, path])
  return <div className="editor" ref={container}/>
}

import { Annotation } from '@codemirror/state'
const EditorViewExternal = Annotation.define<boolean>()
