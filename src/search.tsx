import { useEffect, useRef, useState } from 'react'
import { FileText, Search, Square } from 'lucide-react'
import { native, type Hit } from './desktop'
import { inside } from './desktop'
import { state } from './state'
import { Modal } from './ui'

export interface Command { id: string; title: string; key?: string; run: () => void; disabled?: boolean }
export function SearchPanel({ mode, commands, close, choose, tr }: {
  mode: 'files' | 'full' | 'commands'; commands: Command[]; close: () => void;
  choose: (hit: Hit) => void; tr: (zh: string, en: string) => string
}) {
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<Hit[]>([])
  const [active, setActive] = useState(0)
  const [busy, setBusy] = useState(false)
  const [fault, setFault] = useState('')
  const task = useRef('')
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    setHits([]); setActive(0); setFault('')
    if (mode === 'commands' || !query.trim()) { setBusy(false); return }
    const id = crypto.randomUUID()
    task.current = id
    setBusy(true)
    let alive = true
    const listeners = Promise.all([
      native.on<{ id: string; hits: Hit[] }>('search-batch', (event) => {
        if (alive && event.id === task.current) setHits((old) => [...old, ...event.hits].slice(0, 2000))
      }),
      native.on<{ id: string }>('search-done', (event) => { if (alive && event.id === task.current) setBusy(false) }),
    ])
    const timer = setTimeout(async () => {
      await listeners
      if (!alive) return
      const { roots, tabs, settings } = state()
      try {
        await native.search(id, query.trim(), mode === 'full', roots.map((root) => root.path),
          mode === 'full' ? [] : tabs.filter((tab) => !roots.some((r) => inside(tab.path, r.path))).map((tab) => tab.path), settings.ignored)
      } catch (error) { if (alive) { setFault(String(error)); setBusy(false) } }
    }, 160)
    return () => {
      alive = false
      clearTimeout(timer)
      void native.cancel(id).catch(() => {})
      void listeners.then((callbacks) => callbacks.forEach((dispose) => dispose()))
    }
  }, [query, mode])
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [active])
  const matches = commands.filter((action) => !action.disabled &&
    action.title.toLowerCase().includes(query.toLowerCase().trim()))
  const count = mode === 'commands' ? matches.length : hits.length
  const pick = (index: number) => {
    if (mode === 'commands' && matches[index]) { close(); matches[index].run() }
    else if (hits[index]) { close(); choose(hits[index]) }
  }
  return <Modal open close={close} title={mode === 'files' ? tr('快速打开', 'Quick open') : mode === 'full' ?
    tr('工作空间搜索', 'Search workspaces') : tr('命令面板', 'Command palette')} className="search-modal">
    <div className="search-box"><Search size={17}/>
      <input data-autofocus value={query} placeholder={mode === 'files' ? tr('输入文件名或路径', 'Type a file name or path') :
        mode === 'commands' ? tr('输入命令', 'Type a command') : tr('搜索正文', 'Search document text')}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault(); setActive((value) => Math.max(0, Math.min(count - 1, value + (event.key === 'ArrowDown' ? 1 : -1))))
          } else if (event.key === 'Enter') { event.preventDefault(); pick(active) }
        }}/>
      {busy && <button className="icon-button" aria-label={tr('取消搜索', 'Cancel search')} onClick={() => {
        void native.cancel(task.current); setBusy(false)
      }}><Square size={14}/></button>}
    </div>
    <div className="search-results" ref={list} role="listbox" aria-label={tr('搜索结果', 'Search results')}>
      {mode === 'commands' ? matches.map((command, index) =>
        <button role="option" aria-selected={active === index} key={command.id} onClick={() => pick(index)}>
          <span>{command.title}</span>{command.key && <kbd>{command.key}</kbd>}
        </button>) : hits.map((hit, index) =>
        <button role="option" aria-selected={active === index} key={hit.path + ':' + (hit.line ?? 0)} onClick={() => pick(index)}>
          <FileText size={15}/><span><b>{hit.title}{hit.line ? ' · ' + hit.line : ''}</b><small>{hit.preview}</small></span>
        </button>)}
      {mode !== 'commands' && <div className="search-status" role="status">{fault || (busy ?
        tr('搜索中…', 'Searching…') : query ? tr('结果 ', 'Results ') + hits.length : '')}</div>}
    </div>
  </Modal>
}
