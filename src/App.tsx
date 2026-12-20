import { useTranslation } from './i18n/useTranslation'
import { locales, translateError } from './i18n'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent } from 'react'
import { ArrowLeft, ArrowRight, Bookmark, Minimize, Scan, Search, Settings2, Star, FilePlus2, FolderOpen, Leaf, Menu as MenuIcon, PanelLeft, PanelRight, Pin, X } from 'lucide-react'
import { ContextMenu } from 'radix-ui'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { isMac } from './platform'
import { basename, desktop, inside, join, native, parent, type Hit, type Opened } from './desktop'
import { DocumentTools, DocumentView, Outline, RelatedNote, type Location } from './document'
import { readingPosition } from './navigation'
import { Sidebar } from './sidebar'
import { useTabReorder } from './tab-reorder'
import { SearchPanel, type Command } from './search'
import { Appearance, SettingsPanel } from './settings'
import { useUpdater } from './updater'
import { Menu, Modal, type MenuItem } from './ui'
import { accept, activate, close, dirty, discardDraft, flush, initialize, loadDocument, loadError, openDocument, reload,
  rewritePaths, save, toggleFavorite, setDocumentMode, state, update, useApp, waitForSave, type Mode, type Position } from './state'
import { render } from './markdown/client'
import type { Rendered } from './markdown/engine'
import { findAnchor, hydrate, linkParts, remote } from './markdown/reader'
import typography from './typography.css?raw'
import katexStyle from 'katex/dist/katex.min.css?inline'

interface Question {
  title: string; detail?: string; value?: string; choices: [string, string][]; answer: (value: string | null) => void
}

export default function App() {
  const active = useApp((s) => s.active)
  const docs = useApp((s) => s.docs)
  const doc = active ? docs[active] : undefined
  const tabs = useApp((s) => s.tabs)
  const tab = tabs.find((t) => t.path === active)
  const mode = useApp((s) => s.active ? s.editing[s.active] ?? 'read' : 'read')
  const installingUpdate = useApp((s) => s.installingUpdate)
  const updater = useUpdater()
  const roots = useApp((s) => s.roots)
  const ready = useApp((s) => s.ready)
  const expanded = useApp((s) => s.expanded)
  const settings = useApp((s) => s.settings)
  const leftOpen = useApp((s) => s.leftOpen)
  const rightOpen = useApp((s) => s.rightOpen)
  const left = useApp((s) => s.left)
  const right = useApp((s) => s.right)
  const tr = useTranslation()
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  const dark = settings.theme === 'dark' || (settings.theme === 'system' && systemDark)
  const [immersive, setImmersive] = useState(false)
  const [compact, setCompact] = useState(() => matchMedia('(max-width: 1050px)').matches)
  const [drawer, setDrawer] = useState(false)
  const showLeft = compact ? drawer : leftOpen
  function toggleSidebar() {
    if (compact) setDrawer(value => !value)
    else update({ leftOpen: !leftOpen })
  }
  useEffect(() => {
    const media = matchMedia('(max-width: 1050px)')
    const resize = () => { setCompact(media.matches); setDrawer(false) }
    media.addEventListener('change', resize)
    return () => media.removeEventListener('change', resize)
  }, [])
  const [changed, setChanged] = useState(0)
  const [rendered, setRendered] = useState<{ path: string; source: string; value: Rendered } | null>(null)
  const [failure, setFailure] = useState('')
  const [fileError, setFileError] = useState('')
  const [toast, setToast] = useState('')
  const [modal, setModal] = useState<'files' | 'full' | 'commands' | 'settings' | null>(null)
  const [question, setQuestion] = useState<Question | null>(null)
  const questionRef = useRef<Question | null>(null)
  const [find, setFind] = useState(false)
  const [target, setTarget] = useState<Location | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ heading: '', progress: 0 })
  const favorite = useApp(s => s.favorites.some(row => row.path === s.active))
  const bookmark = useApp(s => s.active ? s.bookmarks[s.active] : undefined)
  const [resume, setResume] = useState<Position>()
  const [related, setRelated] = useState<Location | null>(null)
  const marked = useApp(s => {
    if (!s.active) return false
    const mark = s.bookmarks[s.active]
    const current = s.positions[s.active]
    return !!mark && current?.heading === mark.heading && Math.abs(mark.top - current.top) < 40
  })
  function toggleBookmark() {
    if (!active || !doc) return
    const bookmarks = { ...state().bookmarks }
    if (marked) delete bookmarks[active]
    else bookmarks[active] = state().positions[active] ?? { heading: position.heading, top: 0, offset: 0 }
    update({ bookmarks })
    if (!marked) report(tr('reader.marked'))
  }
  function toggleOutline() {
    if (related) setRelated(null)
    else update({ rightOpen: !rightOpen })
  }
  const [folds, setFolds] = useState<string[]>([])
  const [printing, setPrinting] = useState(false)
  const history = useRef<{ entries: Location[]; index: number }>({ entries: [], index: -1 })
  const reorder = useTabReorder(selectTab)
  useLayoutEffect(() => {
    reorder.bar.current?.querySelector('.tab.active')?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  }, [active, immersive, showLeft])
  const current = useRef({ report: (_e: unknown) => {}, closeTabs: async (_paths: string[]) => true,
    incoming: async () => {}, folder: () => {} })
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const report = useCallback((reason: unknown) => {
    setToast(String(reason))
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), 5000)
  }, [])
  const ask = (input: Omit<Question, 'answer'>) => new Promise<string | null>((resolve) => {
    questionRef.current?.answer(null)
    const next = { ...input, answer: resolve }
    questionRef.current = next
    setQuestion(next)
  })
  const answer = (value: string | null) => {
    questionRef.current?.answer(value)
    questionRef.current = null
    setQuestion(null)
  }
  const safely = (task: Promise<unknown>) => { void task.catch(report) }

  async function open(path: string) {
    if (state().roots.some((root) => root.path === path) || state().recent.some((item) => item.directory && item.path === path)) {
      const root = state().roots.find((row) => row.path === path) ?? state().recent.find((row) => row.path === path)!
      await accept([root])
      update((s) => ({ expanded: [...new Set([...s.expanded, path])] }))
      return path
    }
    try { return await openDocument(path) }
    catch (error) {
      if (String(error) !== 'choose-encoding') throw error
      const encoding = await ask({ title: tr('file.encoding'), detail: basename(path),
        choices: [['UTF-8', 'UTF-8'], ['UTF-16LE', 'UTF-16 LE'], ['UTF-16BE', 'UTF-16 BE'], ['GB18030', 'GB18030']] })
      return encoding ? openDocument(path, encoding) : null
    }
  }
  async function add(items: Opened[]) {
    await accept(items.filter((item) => item.directory))
    for (const item of items.filter((row) => !row.directory)) {
      try { await open(item.path) } catch (error) { report(error) }
    }
  }
  async function pick(directory: boolean) { await add(await native.pick(directory)) }
  async function closeTabs(paths: string[], exiting = false) {
    const discards: string[] = []
    for (const path of paths) {
      const recovered = state().drafts[path]
      if (!exiting && recovered && !state().docs[path]) await loadDocument(path, recovered.encoding)
      await waitForSave(path)
      const doc = state().docs[path]
      if (!dirty(doc)) continue
      const choice = await ask({ title: tr('save.confirm'), detail: doc.title,
        choices: [['save', tr('common.save')], ['discard', tr('common.discard')]] })
      if (!choice) return false
      if (choice === 'save') {
        try { await save(path) } catch (error) { report(error); return false }
        if (dirty(state().docs[path])) { report('disk-conflict'); return false }
      } else if (exiting) discards.push(path)
    }
    if (discards.length) update((s) => ({
      docs: Object.fromEntries(Object.entries(s.docs).map(([path, doc]) =>
        [path, discards.includes(path) ? { ...doc, draft: doc.text } : doc])),
    }))
    if (!exiting) close(paths)
    await flush()
    return true
  }
  current.current = { report, closeTabs: (paths) => closeTabs(paths, true), incoming: async () => add(await native.incoming()),
    folder: () => safely(pick(true)) }

  useEffect(() => {
    let mounted = true
    const subscriptions = [
      native.on('incoming', () => {
        if (state().ready) void current.current.incoming().catch(current.current.report)
      }),
      native.on<string[]>('files-changed', (paths) => {
        const changedPaths = new Set(paths)
        const snapshot = state()
        if (snapshot.expanded.some((dir) => paths.some((path) => path === dir || parent(path) === dir))) {
          setChanged((prev) => prev + 1)
        }
        for (const doc of Object.values(snapshot.docs)) {
          if (changedPaths.has(doc.path)) void loadDocument(doc.path, doc.encoding).catch(() => {})
        }
      }),
    ]
    const authorize = () => current.current.folder()
    window.addEventListener('leafnote-authorize-folder', authorize)
    void Promise.all(subscriptions).then(initialize).then(async () => { if (mounted) await current.current.incoming() }).catch(current.current.report)
    const windowClose = desktop ? getCurrentWindow().onCloseRequested(async (event) => {
      event.preventDefault()
      if (state().installingUpdate) return
      try {
        if (await current.current.closeTabs(state().tabs.map((row) => row.path))) await getCurrentWindow().destroy()
      } catch (error) { current.current.report(error) }
    }) : Promise.resolve(() => {})
    const media = matchMedia('(prefers-color-scheme: dark)')
    const change = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    media.addEventListener('change', change)
    return () => {
      mounted = false
      void Promise.all([...subscriptions, windowClose]).then((dispose) => dispose.forEach((fn) => fn()))
      media.removeEventListener('change', change)
      window.removeEventListener('leafnote-authorize-folder', authorize)
    }
  }, [])
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    document.documentElement.dataset.paper = dark ? settings.darkPaper : settings.lightPaper
    document.documentElement.lang = locales[settings.language].tag
  }, [dark, settings.lightPaper, settings.darkPaper, settings.language])
  useEffect(() => {
    const sheet = new CSSStyleSheet()
    const css = settings.css
    if (!css || /@|\\|(?:url|image-set)\s*\(/i.test(css)) return
    sheet.replaceSync(css)
    if ([...sheet.cssRules].some((rule) => !(rule instanceof CSSStyleRule))) return
    const scoped = new CSSStyleSheet()
    scoped.replaceSync('@scope (.markdown-body) {' + [...sheet.cssRules].map((rule) => rule.cssText).join('\n') + '}')
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, scoped]
    return () => { document.adoptedStyleSheets = document.adoptedStyleSheets.filter((value) => value !== scoped) }
  }, [settings.css])
  useEffect(() => {
    if (!ready) return
    void native.watch([...expanded.filter((p) => roots.some((r) => inside(p, r.path))), ...tabs.map((t) => t.path)]).catch(report)
  }, [expanded, tabs, ready, roots, report])
  useEffect(() => {
    setFileError(''); setFailure(''); setFolds([])
    setRelated(null)
    setResume(active ? state().positions[active] : undefined)
    setPosition({ heading: '', progress: 0 })
  }, [active])
  useEffect(() => {
    if (!active || doc || !ready) return
    let cancelled = false
    void loadDocument(active, tab?.encoding).catch((error) => { if (!cancelled) setFileError(String(error)) })
    return () => { cancelled = true }
  }, [active, doc, ready, tab?.encoding])
  const text = doc?.draft
  useEffect(() => {
    if (!active || text === undefined || mode === 'source') return
    let cancelled = false
    const timer = setTimeout(() => {
      void render(text, dark, mode === 'live').then((value) => {
        if (!cancelled) { setRendered({ path: active, source: text, value }); setFailure('') }
      }).catch((error) => { if (!cancelled) setFailure(String(error || 'render-failed')) })
    }, mode === 'split' || mode === 'live' ? 140 : 0)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [active, text, dark, mode])
  useEffect(() => {
    if (!doc || mode === 'read' || question || installingUpdate || !settings.autosave || !dirty(doc) || doc.conflict || doc.missing) return
    const timer = setTimeout(() => { if (!questionRef.current) void save(doc.path).catch(report) }, 1200)
    return () => clearTimeout(timer)
  }, [doc, mode, question, installingUpdate, settings.autosave, report])

  const resolveWiki = useCallback(async (file: string, source: string) => {
    const reference = /\.(md|markdown)$/i.test(file) ? file : file + '.md'
    try { return await native.resolve(source, reference) } catch (reason) {
      if (/[/\\]/.test(file)) {
        const roots = state().roots
        const root = roots.filter((r) => inside(source, r.path)).sort((a, b) => b.path.length - a.path.length)[0]
        if (root) {
          const anchor = join(root.path, basename(source))
          try { return await native.resolve(source, join(parent(anchor), reference)) } catch { /* use workspace search */ }
        }
      }
      const id = 'wiki-' + crypto.randomUUID()
      const matches: Hit[] = []
      return new Promise<string>((resolve, reject) => {
        let finished = false
        const disposers: (() => void)[] = []
        const complete = (error?: unknown) => {
          if (finished) return
          finished = true
          clearTimeout(timer)
          disposers.forEach((dispose) => dispose())
          const exact = matches.filter((hit) => hit.title.toLowerCase() === basename(reference).toLowerCase())
          if (!error && exact.length === 1) resolve(exact[0].path)
          else reject(exact.length > 1 ? 'ambiguous-wiki' : error ?? reason)
        }
        const timer = setTimeout(() => { void native.cancel(id).catch(() => {}); complete('wiki-timeout') }, 6000)
        const add = (dispose: () => void) => { if (finished) dispose(); else disposers.push(dispose) }
        void Promise.all([
          native.on<{ id: string; hits: Hit[] }>('search-batch', (event) => { if (event.id === id) matches.push(...event.hits) }).then(add),
          native.on<{ id: string }>('search-done', (event) => { if (event.id === id) complete() }).then(add),
        ]).then(() => {
          const { roots, tabs, settings } = state()
          if (!finished) return native.search(id, basename(reference), false, roots.map((r) => r.path), tabs.map((tab) => tab.path), settings.ignored)
        }).catch(complete)
      })
    }
  }, [])
  const onPosition = useCallback((heading: string, progress: number) =>
    setPosition((prev) => prev.heading === heading && prev.progress === progress ? prev : { heading, progress }), [])
  async function navigate(loc: Location, record = true) {
    const from = state().active
    const fromPosition = from ? state().positions[from] : undefined
    const opened = from === loc.path ? loc.path : await open(loc.path)
    if (!opened) return
    if (record) {
      const { entries, index } = history.current
      const revised = entries.slice(0, index + 1)
      if (from) {
        const previous = { path: from, top: fromPosition?.top ?? 0 }
        if (revised.length) revised[revised.length - 1] = previous
        else revised.push(previous)
      }
      revised.push({ ...loc, path: opened })
      history.current = { entries: revised.slice(-100), index: Math.min(revised.length, 100) - 1 }
    }
    setTarget({ ...loc, path: opened })
  }
  function go(delta: number) {
    const { entries, index } = history.current
    const destination = entries[index + delta]
    if (destination) {
      history.current.index += delta
      safely(navigate(destination, false))
    }
  }
  async function link(href: string, source: string) {
    if (remote(href) || href.startsWith('mailto:')) { await native.openUrl(href); return }
    const { file, anchor, wiki } = linkParts(href)
    try {
      const path = file ? wiki ? await resolveWiki(file, source) : await native.resolve(source, file) : source
      if (wiki && file && path !== active && mode === 'read' && !immersive) {
        if (state().active === active) setRelated({ path, anchor })
        return
      }
      await navigate({ path, anchor })
    } catch (reason) {
      if (reason === 'ambiguous-wiki') { setModal('files'); report('ambiguous-wiki'); return }
      if (String(reason) === 'not-authorized') {
        const choice = await ask({ title: tr('file.authorize'), detail: file,
          choices: [['file', tr('file.choose')], ['folder', tr('file.chooseFolder')]] })
        if (!choice) return
        const items = await native.pick(choice === 'folder')
        await add(items)
        if (choice === 'folder' && items.length) await navigate({ path: await native.resolve(source, file), anchor })
        else if (items[0]) await navigate({ path: items[0].path, anchor })
        return
      }
      throw reason
    }
  }
  async function setMode(value: Mode) {
    const path = state().active
    if (!path || questionRef.current || state().installingUpdate) return
    if (!state().editing[path]) {
      if (value !== 'live') return
      const point = scroller.current && readingPosition(scroller.current, state().docs[path].draft)
      setTarget(point ? { path, ...point } : null)
    }
    if (value === 'read') {
      await waitForSave(path)
      const doc = state().docs[path]
      if (!doc || state().active !== path) return
      if (dirty(doc)) {
        const choice = await ask({ title: tr('save.confirm'), detail: doc.title,
          choices: [['save', tr('common.save')], ['discard', tr('save.discard')]] })
        if (!choice) return
        if (choice === 'save') {
          await save(path)
          if (dirty(state().docs[path])) {
            report(state().docs[path]?.missing ? 'missing-file' : 'disk-conflict')
            return
          }
        } else await discardDraft(path)
      }
      setTarget(null)
    }
    setFind(false)
    setDocumentMode(path, value)
  }
  function toggleEdit() { safely(setMode(mode === 'read' ? 'live' : 'read')) }
  function selectTab(path: string) { setTarget(null); activate(path) }
  async function fileAction(action: string, item: Opened) {
    const { path, title, directory } = item
    if (action === 'trash') {
      if (!await ask({ title: tr('file.confirmTrash'), detail: title, choices: [['trash', tr('file.trash')]] })) return
      const affected = state().tabs.filter((row) => inside(row.path, path)).map((row) => row.path)
      if (affected.some((p) => dirty(state().docs[p])) && !await closeTabs(affected, true)) return
      await native.mutate('trash', path)
      close(affected)
      update((s) => ({ bookmarks: Object.fromEntries(Object.entries(s.bookmarks).filter(([p]) => !inside(p, path))),
        recent: s.recent.filter((entry) => !inside(entry.path, path)), favorites: s.favorites.filter((entry) => !inside(entry.path, path)),
        expanded: s.expanded.filter((entry) => !inside(entry, path)) }))
    } else {
      const creating = action.startsWith('new')
      const typed = await ask({ title: action === 'move' ? tr('file.move') : action === 'rename' ?
        tr('file.rename') : action === 'new-file' ? tr('file.newMarkdown') : tr('file.newFolder'),
        value: action === 'move' ? parent(path) : action === 'rename' ? title : action === 'new-file' ? tr('file.untitled') : '',
        choices: [['submit', tr('common.confirm')]] })
      if (!typed?.trim()) return
      let name = typed.trim()
      if (action !== 'move' && (/[\\/]/.test(name) || name === '..' || name === '.')) throw new Error('invalid-name')
      if (action === 'new-file' && !/\.(md|markdown)$/i.test(name)) name += '.md'
      if (action === 'rename' && !directory && !/\.(md|markdown)$/i.test(name)) throw new Error('invalid-extension')
      if (creating) {
        const created = await native.mutate(action, join(directory ? path : parent(path), name))
        if (created && action === 'new-file') await open(created)
        else if (created) update((s) => ({ expanded: [...new Set([...s.expanded, path])] }))
      } else {
        const destination = action === 'move' ? join(name, title) : join(parent(path), name)
        if (destination === path) return
        const moved = await native.mutate('move', path, destination)
        if (moved) rewritePaths(path, moved)
      }
    }
    setChanged((prev) => prev + 1)
  }
  const entries = (item: Opened, root = false): MenuItem[] => [
    ...(item.directory ? [
      { text: tr('file.newMarkdown'), run: () => safely(fileAction('new-file', item)) },
      { text: tr('file.newFolder'), run: () => safely(fileAction('new-directory', item)) },
    ] : []),
    { text: state().favorites.some((row) => row.path === item.path) ? tr('favorite.remove') : tr('favorite.add'),
      run: () => toggleFavorite(item) },
    { text: tr('file.reveal'), run: () => safely(native.reveal(item.path)) },
    { text: tr('file.copyPath'), run: () => safely(navigator.clipboard.writeText(item.path)) },
    { text: tr('file.copyRelative'), run: () => {
      const root = state().roots.filter((root) => inside(item.path, root.path)).sort((a, b) => b.path.length - a.path.length)[0]
      safely(navigator.clipboard.writeText(root ? item.path.slice(root.path.length).replace(/^[/\\]/, '') || '.' : item.title))
    } },
    ...(root ? [{ text: tr('workspace.close'), run: () => update((s) => ({
      roots: s.roots.filter((r) => r.path !== item.path), expanded: s.expanded.filter((p) => !inside(p, item.path)),
    })) }] : [
      { text: tr('file.renamePrompt'), run: () => safely(fileAction('rename', item)) },
      { text: tr('file.movePrompt'), run: () => safely(fileAction('move', item)) },
      { text: tr('file.trashPrompt'), run: () => safely(fileAction('trash', item)), danger: true },
    ]),
  ]

  async function output(format: 'markdown' | 'html' | 'pdf' | 'print' | 'rich') {
    if (!doc || printing) return
    const title = doc.title.replace(/\.(md|markdown)$/i, '')
    if (format === 'markdown') {
      await native.exportText('markdown', doc.title, doc.draft)
      return
    }
    let landscape = false
    let margin = 14
    if (format === 'pdf') {
      const page = await ask({ title: tr('export.pdfSetup'), detail: tr('export.margin'),
        value: '14', choices: [['portrait', tr('export.portrait')], ['landscape', tr('export.landscape')]] })
      if (!page) return
      const [direction, raw] = page.split('\t')
      landscape = direction === 'landscape'
      margin = Math.max(5, Math.min(40, Number(raw) || 14))
    }
    setPrinting(true)
    const surface = document.createElement('article')
    surface.className = 'markdown-body print-content'
    const controller = new AbortController()
    try {
      const result = await render(doc.draft, false)
      await hydrate(surface, result.html, doc.path, { dark: false, settings, exporting: true, resolveWiki, signal: controller.signal })
      for (const details of surface.querySelectorAll('details')) details.open = true
      if (format === 'rich') {
        await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([surface.innerHTML], { type: 'text/html' }),
          'text/plain': new Blob([surface.textContent ?? ''], { type: 'text/plain' }) })])
      }
      if (format === 'html') {
        const fonts = Array.from(katexStyle.matchAll(/url\(([^)]+)\)/g), (m) => m[1])
        const replacements = new Map<string, string>()
        await Promise.all([...new Set(fonts.filter((value) => value.includes('.woff2')))].map(async (url) => {
          try {
            const clean = url.replace(/^['"]|['"]$/g, '')
            const blob = await (await fetch(clean)).blob()
            if (!blob.type.includes('font') && !blob.type.includes('octet-stream')) return
            const data = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader()
              reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(blob)
            })
            replacements.set(url, data)
          } catch { /* MathML remains available */ }
        }))
        const style = katexStyle.replace(/url\(([^)]+)\)/g, (_match, url: string) =>
          replacements.has(url) ? 'url(' + replacements.get(url) + ')' : 'url(data:,)')
        const metaTitle = document.createElement('title')
        metaTitle.textContent = title
        await native.exportText('html', title + '.html', '<!doctype html><html lang="' + locales[settings.language].tag + '"><meta charset="utf-8">' +
          '<meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data: https: http:; font-src data:">' +
          metaTitle.outerHTML + '<style>' + typography + style + '</style><body class="html-export">' + surface.outerHTML + '</body></html>')
      }
      if (format === 'pdf' || format === 'print') {
        document.body.append(surface)
        const styles = document.createElement('style')
        styles.textContent = '@page {size: A4 ' + (landscape ? 'landscape' : 'portrait') + '; margin: ' + margin + 'mm}'
        document.head.append(styles)
        try {
          await document.fonts.ready
          await Promise.race([Promise.allSettled([...surface.querySelectorAll('img')].map((image) => image.decode())),
            new Promise((resolve) => setTimeout(resolve, 2800))])
          await new Promise(requestAnimationFrame)
          await native.print(title + '.pdf', format === 'pdf', landscape, margin)
        } finally {
          if (format === 'print') setTimeout(() => { surface.remove(); styles.remove() }, 10000)
          else { surface.remove(); styles.remove() }
        }
      }
    } finally { controller.abort(); setPrinting(false) }
  }

  const commands: Command[] = [
    { id: 'open', title: tr('file.open'), key: 'Ctrl+O', run: () => safely(pick(false)) },
    { id: 'folder', title: tr('folder.open'), key: 'Ctrl+Shift+O', run: () => safely(pick(true)) },
    { id: 'files', title: tr('search.quick'), key: 'Ctrl+P', run: () => setModal('files') },
    { id: 'commands', title: tr('search.commands'), key: 'Ctrl+Shift+P', run: () => setModal('commands') },
    { id: 'full', title: tr('search.workspace'), key: 'Ctrl+Shift+F', run: () => setModal('full') },
    { id: 'find', title: tr('search.find'), key: 'Ctrl+F', disabled: !doc || mode === 'source' || mode === 'live', run: () => setFind(true) },
    { id: 'close', title: tr('tabs.close'), key: 'Ctrl+W', disabled: !active, run: () => active && safely(closeTabs([active])) },
    { id: 'reopen', title: tr('tabs.reopen'), key: 'Ctrl+Shift+T', run: () => {
      const [last, ...rest] = state().closed
      if (last) safely(openDocument(last.path, last.encoding, last.pinned).then(() => update({ closed: rest })))
    } },
    { id: 'next', title: tr('tabs.next'), key: 'Ctrl+Tab', disabled: tabs.length < 2, run: () =>
      selectTab(tabs[(tabs.findIndex((t) => t.path === active) + 1) % tabs.length].path) },
    { id: 'previous', title: tr('tabs.previous'), key: 'Ctrl+Shift+Tab', disabled: tabs.length < 2, run: () =>
      selectTab(tabs[(tabs.findIndex((t) => t.path === active) + tabs.length - 1) % tabs.length].path) },
    { id: 'left', title: tr('sidebar.toggle'), key: 'Ctrl+B', run: toggleSidebar },
    { id: 'right', title: tr('outline.toggle'), key: 'Ctrl+Shift+B', run: toggleOutline },
    { id: 'immersion', title: tr('focus.toggle'), key: 'Ctrl+Shift+L', run: () => setImmersive((v) => !v) },
    { id: 'edit', title: tr('editor.toggle'), disabled: !doc, run: toggleEdit },
    { id: 'read', title: tr('mode.read'), key: 'Ctrl+1', disabled: !doc || mode === 'read', run: () => safely(setMode('read')) },
    { id: 'source', title: tr('mode.source'), key: 'Ctrl+2', disabled: !doc || mode === 'read', run: () => safely(setMode('source')) },
    { id: 'split', title: tr('mode.split'), key: 'Ctrl+3', disabled: !doc || mode === 'read', run: () => safely(setMode('split')) },
    { id: 'save', title: tr('common.save'), key: 'Ctrl+S', disabled: !doc, run: () => doc && safely(save(doc.path)) },
    { id: 'print', title: tr('export.print'), key: 'Ctrl+Shift+I', disabled: !doc, run: () => safely(output('print')) },
    { id: 'pdf', title: tr('export.pdf'), disabled: !doc, run: () => safely(output('pdf')) },
    { id: 'fullscreen', title: tr('app.fullscreen'), key: 'F11', run: () => {
      if (desktop) safely(getCurrentWindow().isFullscreen().then((v) => getCurrentWindow().setFullscreen(!v)))
    } },
    { id: 'settings', title: tr('settings.title'), key: 'Ctrl+,', run: () => setModal('settings') },
  ]
  for (const command of commands) if (command.key && isMac) command.key = command.key.replace('Ctrl', 'Cmd')
  const readingKeys = useRef<Record<string, () => void>>({})
  readingKeys.current = doc && !modal && !find && !drawer && mode === 'read' ? {
    f: () => setImmersive(value => !value), m: toggleBookmark, t: toggleOutline,
  } : {}
  const commandRef = useRef(commands)
  commandRef.current = commands
  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || state().installingUpdate) return
      if (event.key === 'Escape' && !questionRef.current) { setImmersive(false); setDrawer(false); setRelated(null); return }
      const stroke = [event.ctrlKey && 'Ctrl', event.metaKey && 'Cmd', event.altKey && 'Alt', event.shiftKey && 'Shift', event.key]
        .filter(Boolean).join('+').toLowerCase()
      const action = commandRef.current.find((command) => !command.disabled &&
        (state().settings.keys[command.id] ?? command.key)?.toLowerCase() === stroke)
      if (questionRef.current) return
      if (action) { event.preventDefault(); action.run(); return }
      if (event.repeat || (event.target instanceof Element &&
        event.target.closest('input, textarea, select, [contenteditable], [role="menu"], [role="dialog"]'))) return
      if (Object.hasOwn(readingKeys.current, stroke)) {
        event.preventDefault()
        readingKeys.current[stroke]()
      }
    }
    window.addEventListener('keydown', keyboard)
    return () => window.removeEventListener('keydown', keyboard)
  }, [])

  const resize = (event: PointerEvent<HTMLDivElement>, side: 'left' | 'right') => {
    const start = event.clientX
    const width = side === 'left' ? left : right
    const element = event.currentTarget
    element.setPointerCapture(event.pointerId)
    const move = (event: globalThis.PointerEvent) =>
      update({ [side]: Math.min(side === 'left' ? 450 : 420, Math.max(172, width + (event.clientX - start) * (side === 'left' ? 1 : -1))) })
    const end = () => { element.removeEventListener('pointermove', move); element.removeEventListener('lostpointercapture', end) }
    element.addEventListener('pointermove', move)
    element.addEventListener('lostpointercapture', end)
  }
  const divider = (side: 'left' | 'right') => <div className={'divider ' + side} tabIndex={0} role="separator"
    aria-label={side === 'left' ? tr('sidebar.resize') : tr('outline.resize')}
    aria-orientation="vertical" aria-valuenow={side === 'left' ? left : right}
    onPointerDown={(event) => resize(event, side)} onKeyDown={(event) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return
      event.preventDefault()
      const direction = (event.key === 'ArrowRight' ? 1 : -1) * (side === 'left' ? 1 : -1)
      update({ [side]: Math.min(side === 'left' ? 450 : 420, Math.max(172, (side === 'left' ? left : right) + 12 * direction)) })
    }}/>
  const display = rendered?.path === active ? rendered.value : null
  const workspace = doc && tabs.length === 1 && roots.filter(root => inside(doc.path, root.path))
    .sort((a, b) => b.path.length - a.path.length)[0]
  const viewStyle = {
    '--left': left + 'px', '--right': right + 'px', '--body-size': settings.fontSize + 'px',
    '--body-leading': settings.lineHeight, '--paragraph-gap': settings.paragraphGap + 'px', '--wide-limit': settings.maxWidth + 'px',
    ...(settings.fontFamily ? { '--body-font': settings.fontFamily } : {}),
    ...(settings.codeFont ? { '--mono-font': settings.codeFont } : {}),
    ...(settings.accent ? { '--accent': settings.accent, '--accent-text': settings.accent } : {}),
  } as CSSProperties
  const logo = <svg aria-hidden="true" viewBox="0 0 36 36" width="32" height="32" fill="currentColor">
    <path d="M3 8Q12 9 16 15v15Q11 24 3 24Z" opacity=".65"/>
    <path d="M19 29Q18 21 22 13Q26 6 34 3C33 12 35 23 19 29Z"/>
    <path d="M17 32Q19 22 29 11Q22 22 20 30Z" fill="var(--rail)"/>
    <path d="M7 3q10 2 11 11Q14 9 8 8Z" fill="var(--bookmark)"/>
  </svg>
  return <div className={'app-shell' + (immersive ? ' immersive' : '')} style={viewStyle}>
    <div className="workbench" inert={installingUpdate}>
      {!immersive && (showLeft ? <>
        {compact && <button className="drawer-shade" aria-label={tr('sidebar.toggle')} onClick={toggleSidebar}/>}
        <Sidebar changed={changed} pick={(directory) => safely(pick(directory))}
          closeAll={() => safely(closeTabs(tabs.map((tab) => tab.path)))}
          settings={() => setModal('settings')} search={() => setModal('files')}
          open={(path) => { setDrawer(false); setTarget(null); safely(open(path)) }} items={entries}>
          <div className="brand">{logo}<span>LeafNote</span>
            <button className="icon-button" title={tr('sidebar.toggle')} onClick={toggleSidebar}><PanelLeft size={18}/></button>
          </div>
        </Sidebar>
        {!compact && divider('left')}
      </> : !compact && <div className="slim-rail">
        {logo}
        <button className="icon-button" title={tr('sidebar.toggle')} onClick={toggleSidebar}><PanelLeft size={19}/></button>
        <button className="icon-button" title={tr('search.quick')} onClick={() => setModal('files')}><Search size={19}/></button>
        <button className="icon-button" title={tr('settings.title')} onClick={() => setModal('settings')}><Settings2 size={19}/></button>
      </div>)}
      <div className="reading-area">
        <header className="app-bar">
          {compact && !immersive && <button className="icon-button" title={tr('sidebar.toggle')} onClick={toggleSidebar}><PanelLeft size={18}/></button>}
          {!immersive && <>
            <Menu label={tr('app.menu')} items={commands.map((command) => ({ text: command.title, run: command.run, disabled: command.disabled }))}><MenuIcon size={17}/></Menu>
            <button className="icon-button history" aria-label={tr('nav.back')} onClick={() => go(-1)}><ArrowLeft size={16}/></button>
            <button className="icon-button history" aria-label={tr('nav.forward')} onClick={() => go(1)}><ArrowRight size={16}/></button>
          </>}
          {!!tabs.length && !immersive && <div className="tabbar" ref={reorder.bar} role="tablist" aria-label={tr('tabs.label')}>
            {doc && tabs.length === 1 && <span aria-hidden="true" className="breadcrumbs" title={doc.path}>
              {workspace ? [workspace.title, ...parent(doc.path).slice(workspace.path.length).split(/[/\\]/).filter(Boolean)].join('  /  ') :
                tr('sidebar.external')}  /
            </span>}
            {tabs.map((item, index) => <ContextMenu.Root key={item.path}>
              <ContextMenu.Trigger asChild>
                <div className={'tab' + (item.path === active ? ' active' : '')}
                  data-dragging={reorder.drop?.path === item.path || undefined}
                  data-drop={reorder.drop?.gap === index ? 'before' :
                    reorder.drop?.gap === tabs.length && index === tabs.length - 1 ? 'after' : undefined}>
                  <button className="tab-label" role="tab" aria-selected={item.path === active} title={item.path}
                    {...reorder.label(item.path)}><span>{item.title}</span>
                    {dirty(docs[item.path]) && <i className="dirty-dot" aria-label={tr('tabs.unsaved')}/>}
                    {item.pinned && <Pin size={12}/>}</button>
                  <button className="icon-button tab-close" aria-label={tr('tabs.closeNamed', { title: item.title })}
                    onClick={() => safely(closeTabs([item.path]))}><X size={14}/></button>
                </div>
              </ContextMenu.Trigger>
              <ContextMenu.Portal><ContextMenu.Content className="menu">
                <ContextMenu.Item onSelect={() => update((s) => ({ tabs: s.tabs.map((t) => t.path === item.path ? { ...t, pinned: !t.pinned } : t) }))}>
                  {item.pinned ? tr('tabs.unpin') : tr('tabs.pin')}
                </ContextMenu.Item>
                <ContextMenu.Item onSelect={() => safely(closeTabs([item.path]))}>{tr('common.close')}</ContextMenu.Item>
                <ContextMenu.Item onSelect={() => safely(closeTabs(tabs.filter((tab) => tab.path !== item.path && !tab.pinned).map((tab) => tab.path)))}>
                  {tr('tabs.closeOthers')}</ContextMenu.Item>
                <ContextMenu.Item onSelect={() => commands.find((c) => c.id === 'reopen')!.run()}>{tr('tabs.reopen')}</ContextMenu.Item>
              </ContextMenu.Content></ContextMenu.Portal>
            </ContextMenu.Root>)}
            <button className="icon-button new-tab" title={tr('file.open')} onClick={() => safely(pick(false))}><FilePlus2 size={16}/></button>
          </div>}
          <span className="spacer"/>
          {doc && <button className="icon-button" aria-pressed={immersive} title={tr(immersive ? 'focus.exit' : 'focus.toggle')}
            onClick={() => setImmersive(!immersive)}>{immersive ? <Minimize size={18}/> : <Scan size={18}/>}</button>}
          <Appearance dark={dark}/>
          {!immersive && <button className="icon-button" title={tr('outline.togglePanel')} aria-pressed={rightOpen || !!related}
            onClick={toggleOutline}><PanelRight size={18}/></button>}
          {doc && mode === 'read' && <button className="icon-button bookmark-button" title={tr(marked ? 'reader.removeMark' : 'reader.mark')}
            aria-pressed={marked} onClick={toggleBookmark}><Bookmark size={18} fill={marked ? 'currentColor' : 'none'}/></button>}
          {doc && !immersive && <button className="icon-button favorite-button" aria-pressed={favorite}
            title={tr(favorite ? 'favorite.remove' : 'favorite.add')}
            onClick={() => toggleFavorite({ path: doc.path, title: doc.title, directory: false })}>
            <Star size={18} fill={favorite ? 'currentColor' : 'none'}/>
          </button>}
          {doc && !immersive && <DocumentTools mode={mode} toggleEdit={toggleEdit} locked={installingUpdate}
            extras={[
              { text: tr('focus.toggle'), run: () => setImmersive((value) => !value) },
              { text: tr('common.save'), run: () => safely(save(doc.path)), disabled: !dirty(doc) || !!doc.conflict },
              { text: tr('stats.title'), run: () => {
                const words = display?.words ?? Math.ceil(doc.draft.length / 5)
                void ask({ title: tr('stats.title'), detail:
                  tr('stats.summary', { words, characters: [...doc.draft].length, lines: doc.draft.split(/\r\n|\r|\n/).length,
                    minutes: Math.max(1, Math.ceil(words / 240)) }), choices: [] })
              } },
              { text: tr('copy.markdown'), run: () => safely(navigator.clipboard.writeText(doc.draft)) },
              { text: tr('copy.plain'), run: () => {
                const template = document.createElement('template')
                if (display) template.innerHTML = display.html
                safely(navigator.clipboard.writeText(template.content.textContent ?? doc.draft))
              } },
              { text: tr('copy.rich'), run: () => safely(output('rich')), disabled: printing },
              { text: tr('export.markdown'), run: () => safely(output('markdown')), disabled: printing },
              { text: tr('export.html'), run: () => safely(output('html')), disabled: printing },
              { text: tr('export.pdf'), run: () => safely(output('pdf')), disabled: printing },
              { text: tr('export.print'), run: () => safely(output('print')), disabled: printing },
            ]}/>}
        </header>
        <div className="reading-body">
          <main className="document-area">
            {!doc ? <div className="empty">
              <div className="empty-mark"><Leaf size={32}/></div>
              <h1>{active ? tab?.title ?? basename(active) : 'LeafNote'}</h1>
              <p>{active ? translateError(tr, fileError) || tr('file.opening') : tr('home.read')}</p>
              <div className="empty-actions">
                {active && (fileError || loadError(active)) ?
                  <button className="secondary" onClick={() => safely(open(active))}>{tr('file.reopen')}</button> :
                  <><button className="secondary" onClick={() => safely(pick(false))}><FilePlus2 size={16}/>{tr('file.open')}</button>
                    <button className="secondary" onClick={() => safely(pick(true))}><FolderOpen size={16}/>{tr('folder.open')}</button></>}
              </div>
              {!active && <button className="drop-hint" onClick={() => safely(pick(false))}>{tr('home.drop')}</button>}
            </div> : <>
              {(doc.conflict || doc.missing) && <div className="conflict-banner" role="alert">
                <span>{doc.missing ? tr('save.unavailable') :
                  tr('save.externalChange')}</span>
                {!doc.missing && <>
                  <button onClick={() => safely(native.read(doc.path, doc.encoding).then((disk) =>
                    ask({ title: tr('save.compareTitle'), detail:
                      tr('save.comparison', { draft: doc.draft.slice(0, 9000), disk: disk.text.slice(0, 9000) }), choices: [] })))}>
                    {tr('save.compare')}</button>
                  <button onClick={() => safely(ask({ title: tr('save.confirmReload'),
                    choices: [['reload', tr('save.reload')]] }).then(async (value) => { if (value) await reload(doc.path) }))}>{tr('save.reload')}</button>
                  <button onClick={() => safely(ask({ title: tr('save.confirmOverwrite'),
                    choices: [['overwrite', tr('save.overwrite')]] }).then(async (value) => { if (value) await save(doc.path, true) }))}>{tr('save.overwrite')}</button>
                </>}
                <button onClick={() => safely(output('markdown'))}>{tr('save.as')}</button>
              </div>}
              {failure && mode !== 'source' && <div className="conflict-banner" role="alert" title={failure}>
                {tr('reader.formatError')}
                {mode === 'read' ? <button onClick={toggleEdit}>{tr('editor.enter')}</button> :
                  <button onClick={() => safely(setMode('source'))}>{tr('editor.toSource')}</button>}
              </div>}
              <DocumentView key={doc.path} doc={doc} rendered={display} dark={dark} target={target} scroller={scroller}
                renderedSource={rendered?.path === doc.path ? rendered.source : undefined}
                find={find} setFind={setFind} resolveWiki={resolveWiki} onLink={(href, source) => safely(link(href, source))}
                nav={(where) => safely(navigate(where))} onPosition={onPosition}
                saving={() => { if (!questionRef.current) safely(save(doc.path)) }} mode={mode} setMode={(value) => safely(setMode(value))}
                locked={installingUpdate} hideTools={immersive}/>
            </>}
          </main>
          {(rightOpen || related) && !immersive && <>{divider('right')}
            {related ? <RelatedNote key={related.path + '#' + related.anchor} location={related}
              close={() => setRelated(null)} open={() => safely(navigate(related))}/> :
              <Outline rendered={display} active={position.heading} progress={doc ? position.progress : 0}
                saved={bookmark ?? (resume?.top ? resume : undefined)} bookmarked={!!bookmark}
                restore={pos => active && safely(navigate({ path: active, anchor: pos.heading, offset: pos.offset, top: pos.top }))}
                collapsed={folds} setCollapsed={(id) => setFolds((old) => old.includes(id) ? old.filter((x) => x !== id) : [...old, id])}
                jump={(anchor) => active && safely(navigate({ path: active, anchor }))}/>}
          </>}
        </div>
      </div>
    </div>
    {modal === 'settings' && <SettingsPanel dark={dark} close={() => setModal(null)} report={report} commands={commands} updater={updater}/>}
    {modal && modal !== 'settings' && <SearchPanel key={modal} mode={modal} commands={commands} close={() => setModal(null)}
      choose={(hit) => safely(navigate({ path: hit.path, line: hit.line ?? undefined }))}/>}
    {question && <Modal open close={() => answer(null)} title={question.title} className="question-modal">
      <form onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        const data = new FormData(event.currentTarget)
        const choice = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
        const value = data.get('value')
        const key = choice?.value ?? question.choices[0]?.[0]
        answer(value === null ? key ?? null : key === 'submit' ? String(value) : key + '\t' + value)
      }}>
        {question.detail && <pre className="question-detail">{question.detail}</pre>}
        {question.value !== undefined && <input name="value" aria-label={question.title} data-autofocus required defaultValue={question.value}/>}
        <footer className="modal-footer">
          <button type="button" className="secondary" onClick={() => answer(null)}>{question.choices.length ? tr('common.cancel') : tr('common.close')}</button>
          {question.choices.map(([key, label]) => <button key={key} type="submit" className="secondary" value={key}>{label}</button>)}
        </footer>
      </form>
    </Modal>}
    {toast && <div className="toast" role="status">{translateError(tr, toast)}<button className="icon-button" aria-label={tr('app.dismiss')}
      onClick={() => setToast('')}><X size={14}/></button></div>}
  </div>
}
