import { useTranslation } from './i18n/useTranslation'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Bookmark, BookOpen, ChevronRight, Code2, Columns2, MoreHorizontal, Pencil, X } from 'lucide-react'
import { Reader, findAnchor, type WikiResolver } from './markdown/reader'
import { basename, native } from './desktop'
import { render } from './markdown/client'
import type { Rendered } from './markdown/engine'
import { outlineTree, searchRanges, sourceNode, type Branch } from './navigation'
import { changeDraft, state, update, useApp, type Document, type Mode, type Position } from './state'
import { Menu, type MenuItem } from './ui'

const Editor = lazy(() => import('./editor'))
export interface Location { path: string; anchor?: string; line?: number; column?: number; editorTop?: number; top?: number; offset?: number }

export function DocumentTools({ mode, toggleEdit, locked, extras }: {
  mode: Mode; toggleEdit: () => void; locked: boolean; extras: MenuItem[]
}) {
  const tr = useTranslation()
  const editLabel = mode === 'read' ? tr('editor.edit') : tr('editor.read')
  return <div className="document-tools">
    <button className={'icon-button' + (mode !== 'read' ? ' selected' : '')} aria-label={editLabel} title={editLabel}
      aria-pressed={mode !== 'read'} disabled={locked} onMouseDown={(event) => {
        if (mode === 'read') event.preventDefault()
      }} onClick={toggleEdit}><Pencil size={16}/></button>
    <Menu label={tr('reader.actions')} items={extras}><MoreHorizontal size={19}/></Menu>
  </div>
}

export function DocumentView({ doc, rendered, renderedSource, dark, target, scroller, find, setFind, resolveWiki, onLink, nav, onPosition, saving, mode, setMode, locked, hideTools }: {
  scroller: React.RefObject<HTMLDivElement | null>
  doc: Document; rendered: Rendered | null; renderedSource?: string; dark: boolean; target: Location | null; find: boolean; setFind: (value: boolean) => void
  resolveWiki: WikiResolver; onLink: (href: string, source: string) => void; nav: (where: Location) => void
  onPosition: (heading: string, progress: number) => void; saving: () => void
  mode: Mode; setMode: (mode: Mode) => void; locked: boolean; hideTools: boolean
}) {
  const tr = useTranslation()
  const settings = useApp((s) => s.settings)
  const root = useRef<HTMLElement>(null)
  const restored = useRef('')
  const lastJump = useRef<Location | null>(null)
  const endHeading = useRef('')
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState<Range[]>([])
  const [match, setMatch] = useState(0)
  const [ready, setReady] = useState(0)
  const onReady = useCallback(() => setReady((prev) => prev + 1), [])
  const readerVisible = mode === 'read' || mode === 'split'
  const preview = useMemo(() => rendered?.blocks && renderedSource !== undefined ? {
    source: renderedSource, blocks: rendered.blocks, context: { path: doc.path, dark, settings, resolveWiki },
  } : undefined, [rendered, renderedSource, doc.path, dark, settings, resolveWiki])
  const location = target?.path === doc.path ? target : null
  const editorLine = location?.line ?? rendered?.headings.find((heading) => heading.id === location?.anchor)?.line

  const measure = useCallback(() => {
    const scroll = scroller.current
    const article = root.current
    if (!scroll || !article || !rendered) return
    const top = scroll.getBoundingClientRect().top
    const span = scroll.scrollHeight - scroll.clientHeight
    const atEnd = span - scroll.scrollTop <= 1 && (span > 1 || !!endHeading.current)
    let current = rendered.headings[0]?.id ?? ''
    let offset = 0
    const ids = new Set(rendered.headings.map((heading) => heading.id))
    for (const heading of article.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6')) {
      if (!ids.has(heading.id) || heading.closest('.embedded')) continue
      const relative = heading.getBoundingClientRect().top - top
      if (!atEnd && relative > 80) break
      current = heading.id
      offset = -relative
      // Several short sections can share the same maximum scroll position.
      if (atEnd && current === endHeading.current) break
    }
    const progress = span > 1 ? Math.round(100 * scroll.scrollTop / span) : 100
    onPosition(current, progress)
    const position = { heading: current, offset, top: scroll.scrollTop }
    update((s) => ({ positions: { ...s.positions, [doc.path]: position } }))
  }, [doc.path, onPosition, rendered])
  useEffect(() => {
    if (!rendered || !root.current || !scroller.current || !readerVisible) return
    const scroll = scroller.current
    const article = root.current
    if (restored.current === doc.path) return
    const position = state().positions[doc.path]
    const frame = requestAnimationFrame(() => {
      restored.current = doc.path
      scroll.scrollTop = position?.top ?? 0
      const heading = position?.heading && position.top > 0 ? findAnchor(article, position.heading) : null
      if (heading && position) scroll.scrollTop += heading.getBoundingClientRect().top - scroll.getBoundingClientRect().top + position.offset
      measure()
    })
    return () => cancelAnimationFrame(frame)
  }, [doc.path, measuredIdentity(rendered), readerVisible, ready, measure])
  useEffect(() => {
    if (!readerVisible) restored.current = ''
    const scroll = scroller.current
    if (!scroll) return
    let frame = 0
    let previousTop = scroll.scrollTop
    const handler = () => {
      if (scroll.scrollTop < previousTop) endHeading.current = ''
      previousTop = scroll.scrollTop
      if (frame) return
      frame = requestAnimationFrame(() => { frame = 0; measure() })
    }
    scroll.addEventListener('scroll', handler, { passive: true })
    const observer = new ResizeObserver(handler)
    observer.observe(scroll)
    if (root.current) observer.observe(root.current)
    return () => { scroll.removeEventListener('scroll', handler); observer.disconnect(); cancelAnimationFrame(frame) }
  }, [readerVisible, measure, ready])

  useEffect(() => {
    const article = root.current
    const scroll = scroller.current
    if (!target || target.path !== doc.path || !rendered || !article || !scroll || !ready || lastJump.current === target) return
    lastJump.current = target
    const node = target.anchor ? findAnchor(article, target.anchor) : target.line ? sourceNode(article, target.line) : null
    endHeading.current = ''
    if (node && target.top !== 0) {
      const top = scroll.scrollTop + node.getBoundingClientRect().top - scroll.getBoundingClientRect().top + (target.offset ?? -20)
      const span = scroll.scrollHeight - scroll.clientHeight
      if (target.anchor && (span <= 1 || top >= span - 1)) endHeading.current = node.id
      scroll.scrollTo({ top,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
      if (span - scroll.scrollTop <= 1) measure()
    } else if (target.top != null || !target.anchor) scroll.scrollTo({ top: target.top ?? 0 })
  }, [target, doc.path, ready, mode, rendered])

  useEffect(() => {
    setMatches(find && root.current ? searchRanges(root.current, query) : [])
    setMatch(0)
  }, [query, rendered, find, ready])
  useEffect(() => {
    if (!window.CSS?.highlights || !globalThis.Highlight) return
    CSS.highlights.set('leafnote-find', new Highlight(...matches))
    if (matches[match]) CSS.highlights.set('leafnote-current', new Highlight(matches[match]))
    return () => { CSS.highlights.delete('leafnote-find'); CSS.highlights.delete('leafnote-current') }
  }, [matches, match])
  const jumpMatch = (step: number) => {
    if (!matches.length || !scroller.current) return
    const next = (match + step + matches.length) % matches.length
    setMatch(next)
    const scroll = scroller.current
    scroll.scrollTop += matches[next].getBoundingClientRect().top - scroll.getBoundingClientRect().top - 85
  }
  const modes = [{ value: 'live', icon: BookOpen, label: tr('editor.live') },
    { value: 'source', icon: Code2, label: tr('editor.source') }, { value: 'split', icon: Columns2, label: tr('editor.split') }] as const
  return <>
    {!hideTools && mode !== 'read' && <div className="mode-switch" aria-label={tr('editor.view')}>
      {modes.map(({ value, icon: Icon, label }) => <button className={'tool-button' + (mode === value ? ' selected' : '')}
        key={value} aria-pressed={mode === value} title={label} onClick={() => setMode(value)}><Icon size={15}/><span>{label}</span></button>)}
    </div>}
    {find && readerVisible && <div className="find-bar">
      <input autoFocus aria-label={tr('search.find')} value={query}
        onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => {
          if (event.key === 'Enter') { event.preventDefault(); jumpMatch(event.shiftKey ? -1 : 1) }
          if (event.key === 'Escape') { event.stopPropagation(); setFind(false) }
        }}/>
      <span>{matches.length ? match + 1 : 0} / {matches.length}</span>
      <button className="icon-button" title={tr('find.previous')} onClick={() => jumpMatch(-1)}><ArrowUp size={15}/></button>
      <button className="icon-button" title={tr('find.next')} onClick={() => jumpMatch(1)}><ArrowDown size={15}/></button>
      <button className="icon-button" aria-label={tr('find.close')} onClick={() => setFind(false)}><X size={15}/></button>
    </div>}
    <div className={'document-panes mode-' + mode + ' live-width-' + settings.layout}>
      {mode !== 'read' && <Suspense fallback={<p className="notice">{tr('editor.opening')}</p>}>
        <Editor doc={doc} dark={dark} line={editorLine} column={location?.column} margin={location?.editorTop}
          change={(draft) => changeDraft(doc.path, draft)} save={saving}
          live={mode === 'live'} preview={preview} locked={locked}/>
      </Suspense>}
      {readerVisible && <div ref={scroller} className={'reader-scroll layout-' + settings.layout}>
        {rendered?.attributes.length ? <details className="properties">
          <summary>{tr('reader.properties')}</summary><dl>{rendered.attributes.map(([key, value]) =>
            <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
        </details> : null}
        {rendered ? <Reader path={doc.path} html={rendered.html} reader={root} dark={dark}
          resolveWiki={resolveWiki} onLink={onLink} onReady={onReady}/> : <p className="notice">{tr('reader.formatting')}</p>}
        {rendered && <div className="reader-end"><button className="tool-button" onClick={() => nav({ path: doc.path, top: 0 })}>
          <ArrowUp size={15}/>{tr('reader.top')}</button></div>}
      </div>}
    </div>
  </>
}
const measuredIdentity = (rendered: Rendered | null) => !!rendered

function outlineTitle(title: string) {
  const suffix = title.match(/(?:（[^（）]+）|\([^()]+\))$/u)?.[0]
  return suffix ? <>{title.slice(0, -suffix.length)}<span>{suffix}</span></> : title
}

export function Outline({ rendered, active, progress, collapsed, setCollapsed, jump, saved, bookmarked, restore }: {
  rendered: Rendered | null; active: string; progress: number; collapsed: string[]
  saved?: Position; bookmarked: boolean; restore: (pos: Position) => void
  setCollapsed: (id: string) => void; jump: (id: string) => void
}) {
  const tr = useTranslation()
  const scroll = useRef<HTMLDivElement>(null)
  useEffect(() => { scroll.current?.querySelector('[aria-current="location"]')?.scrollIntoView({ block: 'nearest' }) }, [active])
  function rows(items: Branch[], depth = 0) {
    return items.map((item) => <div key={item.id}>
      <div className={'outline-row' + (active === item.id ? ' selected' : '')}
        style={{ paddingLeft: 'calc(' + depth + ' * clamp(7px, 5cqi, 14px))' }}>
        {item.children.length > 0 && <button className="icon-button outline-toggle"
          aria-label={collapsed.includes(item.id) ? tr('outline.expand') : tr('outline.collapse')}
          aria-expanded={!collapsed.includes(item.id)} onClick={() => setCollapsed(item.id)}>
          <ChevronRight className={collapsed.includes(item.id) ? 'chevron' : 'chevron expanded'} size={12}/></button>}
        <button className="outline-title" title={item.title} aria-label={item.title}
          aria-current={active === item.id ? 'location' : undefined} onClick={() => jump(item.id)}>{outlineTitle(item.title)}</button>
        <Menu label={tr('outline.copyHeading')} items={[
          { text: tr('outline.copyAnchor'), run: () => void navigator.clipboard.writeText('#' + item.id) },
        ]}><MoreHorizontal size={13}/></Menu>
      </div>
      {!collapsed.includes(item.id) && rows(item.children, depth + 1)}
    </div>)
  }
  return <aside className="outline" aria-label={tr('outline.label')}>
    <header className="rail-head"><strong>{tr('outline.title')}</strong></header>
    <div className="outline-scroll" ref={scroll}>
      {rendered?.headings.length ? rows(outlineTree(rendered.headings)) : <p>{tr('outline.empty')}</p>}
      {saved && <button className="resume" onClick={() => restore(saved)}>
        <Bookmark size={17} fill="currentColor"/>
        <span>{tr(bookmarked ? 'reader.bookmark' : 'reader.resume')}</span>
        <strong>{rendered?.headings.find(h => h.id === saved.heading)?.title ?? tr('reader.start')}</strong>
      </button>}
    </div>
    <footer className="progress-box"><span>{tr('outline.progress')} · {progress}%</span>
      <progress aria-label={tr('outline.progress')} max="100" value={progress}/>
    </footer>
  </aside>
}

export function RelatedNote({ location, close, open }: {
  location: Location; close: () => void; open: () => void
}) {
  const tr = useTranslation()
  const [preview, setPreview] = useState<{ title: string; paragraphs: string[] } | null>(null)
  const { path, anchor } = location
  useEffect(() => {
    let cancelled = false
    async function load() {
      const text = state().docs[path]?.draft ?? (await native.read(path)).text
      if (cancelled) return
      const result = await render(text, false)
      if (cancelled) return
      const template = document.createElement('template')
      template.innerHTML = result.html
      const start = anchor && findAnchor(template.content, anchor)
      const paragraphs: string[] = []
      for (const node of template.content.querySelectorAll('p, li')) {
        if (start && !(start.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)) continue
        if (node.parentElement?.closest('li')) continue
        if (node.textContent) paragraphs.push(node.textContent.slice(0, 500))
        if (paragraphs.length === 5) break
      }
      setPreview({ title: (start && start.textContent) || result.headings[0]?.title || basename(path), paragraphs })
    }
    void load().catch(() => {
      if (!cancelled) setPreview({ title: basename(path), paragraphs: [tr('reader.formatError')] })
    })
    return () => { cancelled = true }
  }, [path, anchor, tr])
  return <aside className="outline related" aria-label={tr('reader.related')}>
    <header className="rail-head"><strong>{tr('reader.related')}</strong>
      <button className="icon-button" aria-label={tr('common.close')} onClick={close}><X size={16}/></button>
    </header>
    <div className="outline-scroll">
      <h3>{preview?.title ?? tr('file.opening')}</h3>
      {preview?.paragraphs.map((text, index) => <p key={index}>{text}</p>)}
      <button className="tool-button" onClick={open}>{tr('reader.openFull')}<ChevronRight size={14}/></button>
    </div>
  </aside>
}
