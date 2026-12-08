import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronRight, FileText, Folder, FolderOpen, FolderPlus, MoreHorizontal, Search, Settings2 } from 'lucide-react'
import { ContextMenu } from 'radix-ui'
import { inside, native, type Entry, type Opened } from './desktop'
import { update, useApp } from './state'
import { Menu, type MenuItem } from './ui'

type Row = Opened & { depth: number; root?: boolean }
export const Sidebar = memo(function Sidebar({ pick, settings, search, open, items, changed, tr }: {
  pick: (directory: boolean) => void; settings: () => void; search: () => void
  open: (path: string) => void; items: (item: Opened, root?: boolean) => MenuItem[]
  changed: number; tr: (zh: string, en: string) => string
}) {
  const roots = useApp((s) => s.roots)
  const tabs = useApp((s) => s.tabs)
  const current = useApp((s) => s.active)
  const expanded = useApp((s) => s.expanded)
  const ignored = useApp((s) => s.settings.ignored)
  const sort = useApp((s) => s.settings.sort)
  const favorites = useApp((s) => s.favorites)
  const recent = useApp((s) => s.recent)
  const [loaded, setLoaded] = useState<Record<string, Entry[]>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [scroll, setScroll] = useState({ top: 0, height: 700 })
  const scrollRef = useRef<HTMLDivElement>(null)
  const treeRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let alive = true
    const paths = expanded.filter((path) => roots.some((root) => inside(path, root.path)))
    void Promise.all(paths.map(async (path) => {
      try {
        const rows = await native.list(path, ignored)
        if (alive) {
          setLoaded((prev) => ({ ...prev, [path]: rows }))
          setErrors((prev) => prev[path] ? { ...prev, [path]: '' } : prev)
        }
      } catch {
        if (alive) setErrors((prev) => ({ ...prev, [path]: tr('无法读取目录', 'Cannot read folder') }))
      }
    }))
    return () => { alive = false }
  }, [roots, expanded, ignored, changed, tr])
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
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const handle = () => setScroll({ top: el.scrollTop, height: el.clientHeight })
    const observer = new ResizeObserver(handle)
    observer.observe(el)
    el.addEventListener('scroll', handle, { passive: true })
    return () => { observer.disconnect(); el.removeEventListener('scroll', handle) }
  }, [])
  useEffect(() => {
    const el = scrollRef.current
    const tree = treeRef.current
    const index = rows.findIndex((row) => row.path === current)
    if (!el || !tree || index < 0) return
    const top = tree.offsetTop + index * 30
    if (top < el.scrollTop || top + 30 > el.scrollTop + el.clientHeight) el.scrollTop = Math.max(0, top - el.clientHeight / 3)
  }, [current, rows])
  const toggle = (path: string) => update((s) => ({ expanded: s.expanded.includes(path) ?
    s.expanded.filter((p) => p !== path) : [...s.expanded, path] }))
  const external = tabs.filter((tab) => !roots.some((root) => inside(tab.path, root.path)))
  const itemRow = (row: Row) => {
    const openFolder = expanded.includes(row.path)
    return <ContextMenu.Root key={row.path}>
      <ContextMenu.Trigger asChild>
        <button className={'tree-row' + (row.path === current ? ' selected' : '')}
          style={{ paddingLeft: 8 + row.depth * 15 }} title={errors[row.path] || row.path}
          aria-current={row.path === current || undefined} aria-expanded={row.directory ? openFolder : undefined}
          onClick={() => row.directory ? toggle(row.path) : open(row.path)}>
          {row.directory && <ChevronRight className={openFolder ? 'chevron expanded' : 'chevron'} size={12}/>}
          {row.directory ? (openFolder ? <FolderOpen size={16}/> : <Folder size={16}/>) : <FileText size={15}/>}
          <span>{row.title}</span>{errors[row.path] && <i aria-label={errors[row.path]}>!</i>}
        </button>
      </ContextMenu.Trigger>
      <ContextMenu.Portal><ContextMenu.Content className="menu">
        {items(row, row.root).map((item) => <ContextMenu.Item key={item.text} disabled={item.disabled}
          className={item.danger ? 'danger' : undefined} onSelect={item.run}>{item.text}</ContextMenu.Item>)}
      </ContextMenu.Content></ContextMenu.Portal>
    </ContextMenu.Root>
  }
  const asRows = (list: Opened[]) => list.map((item) => itemRow({ ...item, depth: 0 }))
  const from = rows.length < 180 ? 0 : Math.max(0, Math.floor(scroll.top / 30) - 12)
  const to = rows.length < 180 ? rows.length : Math.min(rows.length, from + Math.ceil(scroll.height / 30) + 28)
  return <aside className="sidebar" aria-label={tr('工作空间', 'Workspace')}>
    <header className="rail-head"><strong>{tr('工作空间', 'Workspace')}</strong><span className="spacer"/>
      <button className="icon-button" onClick={() => pick(true)} title={tr('打开文件夹', 'Open folder')} aria-label={tr('打开文件夹', 'Open folder')}><FolderPlus size={17}/></button>
      <Menu label={tr('工作空间操作', 'Workspace actions')} items={[
        { text: tr('打开文件…', 'Open file…'), run: () => pick(false) },
        { text: tr('打开文件夹…', 'Open folder…'), run: () => pick(true) },
        { text: tr('按名称排序', 'Sort by name'), run: () => update((s) => ({ settings: { ...s.settings, sort: 'name' } })) },
        { text: tr('按修改时间排序', 'Sort by date'), run: () => update((s) => ({ settings: { ...s.settings, sort: 'modified' } })) },
      ]}><MoreHorizontal size={17}/></Menu>
    </header>
    <button className="file-search" onClick={search}><Search size={15}/><span>{tr('搜索文件…', 'Find files…')}</span><kbd>Ctrl+P</kbd></button>
    <div className="rail-scroll" ref={scrollRef}>
      <div className="tree" ref={treeRef} style={{ paddingTop: from * 30, paddingBottom: (rows.length - to) * 30 }}>
        {rows.slice(from, to).map(itemRow)}
      </div>
      {!roots.length && <button className="rail-add" onClick={() => pick(true)}>{tr('打开文件夹', 'Open folder')}</button>}
      {!!external.length && <section className="rail-group"><h2>{tr('外部文件', 'External files')}</h2>
        {asRows(external.map((tab) => ({ ...tab, directory: false })))}
      </section>}
      <details className="rail-group"><summary>{tr('收藏', 'Favorites')}<ChevronRight size={13}/></summary>
        {favorites.length ? asRows(favorites) : <p>{tr('暂无收藏', 'No favorites yet')}</p>}
      </details>
      <details className="rail-group"><summary>{tr('最近阅读', 'Recent')}<ChevronRight size={13}/></summary>
        {recent.length ? recent.map((item) => <button className="tree-row" key={item.path} title={item.path}
          onClick={() => open(item.path)}>{item.directory ? <Folder size={15}/> : <FileText size={15}/>}<span>{item.title}</span></button>) :
          <p>{tr('暂无记录', 'No recent files')}</p>}
      </details>
    </div>
    <footer className="rail-foot"><button className="tool-button" onClick={settings}><Settings2 size={16}/>{tr('设置', 'Settings')}</button></footer>
  </aside>
})
