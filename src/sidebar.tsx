import { useTranslation } from './i18n/useTranslation'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { ChevronRight, History, Star, FileSymlink, FileText, Folder, FolderOpen, FolderPlus, GripVertical, MoreHorizontal, Search, Settings2 } from 'lucide-react'
import { ContextMenu } from 'radix-ui'
import { inside, native, type Entry, type Opened } from './desktop'
import { update, useApp } from './state'
import { Menu, type MenuItem } from './ui'
import { isSidebarSection, moveSidebarSection, type SidebarSection } from './sidebar-order'

const rowHeight = 35

type Row = Opened & { depth: number; root?: boolean }
export const Sidebar = memo(function Sidebar({ pick, settings, search, open, closeAll, items, changed, children }: {
  children: React.ReactNode
  pick: (directory: boolean) => void; settings: () => void; search: () => void
  closeAll: () => void
  open: (path: string) => void; items: (item: Opened, root?: boolean) => MenuItem[]
  changed: number
}) {
  const tr = useTranslation()
  const roots = useApp((s) => s.roots)
  const tabs = useApp((s) => s.tabs)
  const current = useApp((s) => s.active)
  const expanded = useApp((s) => s.expanded)
  const ignored = useApp((s) => s.settings.ignored)
  const sort = useApp((s) => s.settings.sort)
  const recent = useApp(s => s.recent).filter(item => !item.directory)
  const favorites = useApp((s) => s.favorites)
  const order = useApp((s) => s.sidebarOrder)
  const [loaded, setLoaded] = useState<Record<string, Entry[]>>({})
  const [errors, setErrors] = useState<Record<string, boolean>>({})
  const [scroll, setScroll] = useState({ top: 0, height: 700, tree: 0 })
  const scrollRef = useRef<HTMLDivElement>(null)
  const treeRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ source: SidebarSection; pointer: number; start: number; x: number; y: number; moved: boolean } | null>(null)
  const [drop, setDrop] = useState<{ target: SidebarSection; side: 'before' | 'after' } | null>(null)
  const [dragging, setDragging] = useState(false)
  const [announcement, announce] = useState('')
  useEffect(() => {
    let alive = true
    const paths = expanded.filter((path) => roots.some((root) => inside(path, root.path)))
    void Promise.all(paths.map(async (path) => {
      try {
        const rows = await native.list(path, ignored)
        if (alive) {
          setLoaded((prev) => ({ ...prev, [path]: rows }))
          setErrors((prev) => prev[path] ? { ...prev, [path]: false } : prev)
        }
      } catch {
        if (alive) setErrors((prev) => ({ ...prev, [path]: true }))
      }
    }))
    return () => { alive = false }
  }, [roots, expanded, ignored, changed])
  const rows = useMemo(() => {
    const output: Row[] = []
    const add = (item: Opened, depth: number, root = false) => {
      output.push({ ...item, depth, root })
      if (item.directory && expanded.includes(item.path)) {
        const children = (loaded[item.path] ?? []).slice().sort((a, b) =>
          Number(b.directory) - Number(a.directory) || (sort === 'modified' ? b.modified - a.modified : 0) ||
          a.title.localeCompare(b.title, undefined, { numeric: true }))
        children.forEach((child) => add(child, depth + 1))
      }
    }
    roots.forEach((root) => add(root, 0, true))
    return output
  }, [roots, loaded, expanded, sort])
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const handle = () => {
      const tree = treeRef.current
      const next = { top: el.scrollTop, height: el.clientHeight,
        tree: tree ? Math.round(tree.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop) : 0 }
      setScroll((old) => old.top === next.top && old.height === next.height && old.tree === next.tree ? old : next)
    }
    const observer = new ResizeObserver(handle)
    observer.observe(el)
    el.querySelectorAll('[data-sidebar-section]').forEach((section) => observer.observe(section))
    handle()
    el.addEventListener('scroll', handle, { passive: true })
    return () => { observer.disconnect(); el.removeEventListener('scroll', handle) }
  }, [order])
  useEffect(() => {
    const el = scrollRef.current
    const tree = treeRef.current
    const index = rows.findIndex((row) => row.path === current)
    if (!el || !tree || index < 0) return
    const top = tree.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop + index * rowHeight
    if (top < el.scrollTop || top + rowHeight > el.scrollTop + el.clientHeight) el.scrollTop = Math.max(0, top - el.clientHeight / 3)
  }, [current, rows])
  const toggle = (path: string) => update((s) => ({ expanded: s.expanded.includes(path) ?
    s.expanded.filter((p) => p !== path) : [...s.expanded, path] }))
  const external = tabs.filter((tab) => !roots.some((root) => inside(tab.path, root.path)))
  const itemRow = (row: Row) => {
    const openFolder = expanded.includes(row.path)
    const error = errors[row.path] && tr('sidebar.folderError')
    return <ContextMenu.Root key={row.path}>
      <ContextMenu.Trigger asChild>
        <button className={'tree-row' + (row.path === current ? ' selected' : '')}
          style={{ paddingLeft: 8 + row.depth * 15, height: rowHeight }} title={error || row.path}
          aria-current={row.path === current || undefined} aria-expanded={row.directory ? openFolder : undefined}
          onClick={() => row.directory ? toggle(row.path) : open(row.path)}>
          {row.directory && <ChevronRight className={openFolder ? 'chevron expanded' : 'chevron'} size={12}/>}
          {row.directory ? (openFolder ? <FolderOpen size={16}/> : <Folder size={16}/>) : <FileText size={15}/>}
          <span>{row.title}</span>{error && <i aria-label={error}>!</i>}
        </button>
      </ContextMenu.Trigger>
      <ContextMenu.Portal><ContextMenu.Content className="menu">
        {items(row, row.root).map((item) => <ContextMenu.Item key={item.text} disabled={item.disabled}
          className={item.danger ? 'danger' : undefined} onSelect={item.run}>{item.text}</ContextMenu.Item>)}
      </ContextMenu.Content></ContextMenu.Portal>
    </ContextMenu.Root>
  }
  const asRows = (list: Opened[]) => list.map((item) => itemRow({ ...item, depth: 0 }))
  const from = rows.length < 180 ? 0 : Math.min(rows.length, Math.max(0, Math.floor((scroll.top - scroll.tree) / rowHeight) - 12))
  const to = rows.length < 180 ? rows.length : Math.min(rows.length, from + Math.ceil(scroll.height / rowHeight) + 28)
  const labels = {
    recent: tr('sidebar.recent'),
    workspace: tr('sidebar.workspace'), external: tr('sidebar.external'),
    favorites: tr('sidebar.favorites'), open: tr('sidebar.current'),
  }
  function reorder(source: SidebarSection, target: SidebarSection, side: 'before' | 'after') {
    const next = moveSidebarSection(order, source, target, side)
    if (next !== order) {
      update({ sidebarOrder: next })
      const position = next.indexOf(source) + 1
      announce(tr('sidebar.moved', { section: labels[source], position }))
    }
  }
  function hit(x: number, y: number, source: SidebarSection) {
    const scroll = scrollRef.current
    const target = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-sidebar-section]')
    if (!target || !scroll?.contains(target)) return null
    const id = target.dataset.sidebarSection
    if (!isSidebarSection(id) || id === source) return null
    const header = target.firstElementChild?.getBoundingClientRect()
    if (!header) return null
    const side: 'before' | 'after' = y < header.top + header.height / 2 ? 'before' : 'after'
    return { target: id, side }
  }
  function pointerMove(event: PointerEvent<HTMLButtonElement>) {
    const active = drag.current
    if (!active || event.pointerId !== active.pointer) return
    active.x = event.clientX
    active.y = event.clientY
    active.moved ||= Math.abs(active.y - active.start) > 4
    if (active.moved) setDrop(hit(active.x, active.y, active.source))
  }
  useEffect(() => {
    let frame = 0
    const scroll = () => {
      const active = drag.current
      const container = scrollRef.current
      if (active?.moved && container) {
        const rect = container.getBoundingClientRect()
        if (active.x >= rect.left && active.x <= rect.right && active.y >= rect.top && active.y <= rect.bottom) {
          const speed = active.y < rect.top + 34 ? -8 : active.y > rect.bottom - 34 ? 8 : 0
          if (speed) {
            const previous = container.scrollTop
            container.scrollTop += speed
            if (previous !== container.scrollTop) setDrop(hit(active.x, active.y, active.source))
          }
        }
      }
      if (drag.current) frame = requestAnimationFrame(scroll)
    }
    if (dragging) frame = requestAnimationFrame(scroll)
    return () => cancelAnimationFrame(frame)
  }, [dragging])
  const [collapsed, setCollapsed] = useState<Partial<Record<SidebarSection, boolean>>>({ favorites: true, recent: true, external: true })
  const workspaceActions = <>
    <button className="icon-button" onClick={() => pick(true)} title={tr('folder.open')} aria-label={tr('folder.open')}><FolderPlus size={17}/></button>
    <Menu label={tr('sidebar.actions')} items={[
      { text: tr('sidebar.openFile'), run: () => pick(false) },
      { text: tr('sidebar.openFolder'), run: () => pick(true) },
      { text: tr('sidebar.byName'), run: () => update((s) => ({ settings: { ...s.settings, sort: 'name' } })) },
      { text: tr('sidebar.byDate'), run: () => update((s) => ({ settings: { ...s.settings, sort: 'modified' } })) },
    ]}><MoreHorizontal size={17}/></Menu>
  </>
  const content = {
    recent: recent.length ? asRows(recent) : <p>{tr('sidebar.noRecent')}</p>,
    workspace: <>
      <div className="tree" ref={treeRef} style={{ paddingTop: from * rowHeight, paddingBottom: (rows.length - to) * rowHeight }}>
        {rows.slice(from, to).map(itemRow)}
      </div>
      {!roots.length && <button className="rail-add" onClick={() => pick(true)}>{tr('folder.open')}</button>}
    </>,
    external: external.length ? asRows(external.map((tab) => ({ ...tab, directory: false }))) : <p>{tr('sidebar.noExternal')}</p>,
    favorites: favorites.length ? asRows(favorites) : <p>{tr('sidebar.noFavorites')}</p>,
    open: tabs.length ? asRows(tabs.map((tab) => ({ ...tab, directory: false }))) : <p>{tr('sidebar.noOpen')}</p>,
  }
  return <aside className="sidebar" aria-label={tr('sidebar.workspace')}>
    {children}
    <button className="file-search" onClick={search}><Search size={15}/><span>{tr('sidebar.find')}</span><kbd>Ctrl+P</kbd></button>
    <div className="rail-scroll" ref={scrollRef}>
      {order.map((section, index) => <section className="rail-group sidebar-section" data-sidebar-section={section}
        data-drop={drop?.target === section ? drop.side : undefined} key={section} aria-label={labels[section]}>
        <header className="sidebar-section-head">
          <button className="sidebar-section-title" aria-expanded={!collapsed[section]}
            onClick={() => setCollapsed((old) => ({ ...old, [section]: !old[section] }))}>
            <ChevronRight size={12} className={collapsed[section] ? 'chevron' : 'chevron expanded'}/>
            {section === 'recent' && <History size={15}/>}
            {section === 'favorites' && <Star size={15}/>}
            {section === 'external' && <FileSymlink size={15}/>}
            {labels[section]}
          </button>
          {section === 'workspace' && workspaceActions}
          {section === 'open' && <button className="tool-button close-all" disabled={!tabs.length}
            onClick={closeAll}>{tr('sidebar.closeAll')}</button>}
          <button className="icon-button sidebar-grip" aria-label={tr('sidebar.reorder', { section: labels[section] })}
            title={tr('sidebar.drag')}
            onPointerDown={(event) => {
              if (event.button !== 0 || drag.current) return
              event.currentTarget.setPointerCapture(event.pointerId)
              drag.current = { source: section, pointer: event.pointerId, start: event.clientY,
                x: event.clientX, y: event.clientY, moved: false }
              setDragging(true)
            }}
            onPointerMove={pointerMove}
            onPointerUp={(event) => {
              const active = drag.current
              if (!active || active.pointer !== event.pointerId) return
              const destination = active.moved ? hit(event.clientX, event.clientY, section) : null
              drag.current = null
              setDragging(false)
              setDrop(null)
              if (destination) reorder(section, destination.target, destination.side)
            }}
            onLostPointerCapture={() => { drag.current = null; setDragging(false); setDrop(null) }}
            onKeyDown={(event) => {
              if (!event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return
              event.preventDefault()
              event.stopPropagation()
              const up = event.key === 'ArrowUp'
              const target = order[index + (up ? -1 : 1)]
              if (target) {
                const grip = event.currentTarget
                reorder(section, target, up ? 'before' : 'after')
                requestAnimationFrame(() => grip.focus())
              }
            }}><GripVertical size={14}/></button>
        </header>
        <div hidden={!!collapsed[section]}>{content[section]}</div>
      </section>)}
    </div>
    <div role="status" className="sr-only">{announcement}</div>
    <footer className="rail-foot"><button className="tool-button" onClick={settings}><Settings2 size={16}/>{tr('settings.title')}</button></footer>
  </aside>
})
