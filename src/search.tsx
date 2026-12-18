import { useTranslation } from './i18n/useTranslation'
import { translateError } from './i18n'
import { useEffect, useRef, useState } from 'react'
import { FileText, Search, Square } from 'lucide-react'
import { native, type Hit } from './desktop'
import { inside } from './desktop'
import { state } from './state'
import { Modal } from './ui'

export interface Command { id: string; title: string; key?: string; run: () => void; disabled?: boolean }
export function SearchPanel({ mode, commands, close, choose }: {
  mode: 'files' | 'full' | 'commands'; commands: Command[]; close: () => void;
  choose: (hit: Hit) => void
}) {
  const tr = useTranslation()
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
  return <Modal open close={close} title={mode === 'files' ? tr('search.quick') : mode === 'full' ?
    tr('search.workspace') : tr('search.commands')} className="search-modal">
    <div className="search-box"><Search size={17}/>
      <input data-autofocus value={query} placeholder={mode === 'files' ? tr('search.pathHint') :
        mode === 'commands' ? tr('search.commandHint') : tr('search.textHint')}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault(); setActive((value) => Math.max(0, Math.min(count - 1, value + (event.key === 'ArrowDown' ? 1 : -1))))
          } else if (event.key === 'Enter') { event.preventDefault(); pick(active) }
        }}/>
      {busy && <button className="icon-button" aria-label={tr('search.cancel')} onClick={() => {
        void native.cancel(task.current); setBusy(false)
      }}><Square size={14}/></button>}
    </div>
    <div className="search-results" ref={list} role="listbox" aria-label={tr('search.results')}>
      {mode === 'commands' ? matches.map((command, index) =>
        <button role="option" aria-selected={active === index} key={command.id} onClick={() => pick(index)}>
          <span>{command.title}</span>{command.key && <kbd>{command.key}</kbd>}
        </button>) : hits.map((hit, index) =>
        <button role="option" aria-selected={active === index} key={hit.path + ':' + (hit.line ?? 0)} onClick={() => pick(index)}>
          <FileText size={15}/><span><b>{hit.title}{hit.line ? ' · ' + hit.line : ''}</b><small>{hit.preview}</small></span>
        </button>)}
      {mode !== 'commands' && <div className="search-status" role="status">{translateError(tr, fault) || (busy ?
        tr('search.busy') : query ? tr('search.count', { count: hits.length }) : '')}</div>}
    </div>
  </Modal>
}
