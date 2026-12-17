import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent } from 'react'
import { ArrowLeft, ArrowRight, FilePlus2, FileText, FolderOpen, Leaf, Menu as MenuIcon, PanelLeft, PanelRight, Pin, X } from 'lucide-react'
import { ContextMenu } from 'radix-ui'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { isMac } from './platform'
import { basename, desktop, inside, join, native, parent, type Hit, type Opened } from './desktop'
import { DocumentView, Outline, type Location } from './document'
import { readingPosition } from './navigation'
import { Sidebar } from './sidebar'
import { SearchPanel, type Command } from './search'
import { SettingsPanel } from './settings'
import { useUpdater } from './updater'
import { Menu, Modal, type MenuItem } from './ui'
import { accept, activate, close, dirty, discardDraft, flush, initialize, loadDocument, loadError, openDocument, reload,
  rewritePaths, save, setDocumentMode, state, update, useApp, waitForSave, type Mode } from './state'
import { render } from './markdown/client'
import type { Rendered } from './markdown/engine'
import { findAnchor, hydrate, linkParts, remote } from './markdown/reader'
import typography from './typography.css?raw'
import katexStyle from 'katex/dist/katex.min.css?inline'

interface Question {
  title: string; detail?: string; value?: string; choices: [string, string][]; answer: (value: string | null) => void
}
const errorLabels: Record<string, [string, string]> = {
  'not-authorized': ['需要授权访问该文件或它所在的文件夹。', 'Authorize the file or its folder first.'],
  'disk-conflict': ['磁盘上的文档已更改，请处理保存冲突。', 'The document changed on disk. Resolve the save conflict first.'],
  'desktop-required': ['请在 LeafNote 桌面应用打开本地文件。', 'Use the LeafNote desktop app to open local files.'],
  'workspace-root': ['请先关闭受影响的工作空间。', 'Close the affected workspace first.'],
  'already-exists': ['目标已存在。', 'The destination already exists.'],
  'pdf-platform': ['此平台可通过打印对话框保存 PDF。', 'Use the print dialog to save PDF on this platform.'],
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
  const tr = useCallback((zh: string, en: string) => settings.language === 'zh' ? zh : en, [settings.language])
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  const dark = settings.theme === 'dark' || (settings.theme === 'system' && systemDark)
  const [immersive, setImmersive] = useState(false)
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
  const [folds, setFolds] = useState<string[]>([])
  const [printing, setPrinting] = useState(false)
  const history = useRef<{ entries: Location[]; index: number }>({ entries: [], index: -1 })
  const dragging = useRef('')
  const current = useRef({ report: (_e: unknown) => {}, closeTabs: async (_paths: string[]) => true,
    incoming: async () => {}, folder: () => {} })
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const report = useCallback((reason: unknown) => {
    const key = String(reason).replace(/^Error: /, '')
    const label = errorLabels[key]
    setToast(label ? tr(...label) : key)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), 5000)
  }, [tr])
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
      const encoding = await ask({ title: tr('选择文档编码', 'Choose document encoding'), detail: basename(path),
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
      const choice = await ask({ title: tr('保存更改？', 'Save changes?'), detail: doc.title,
        choices: [['save', tr('保存', 'Save')], ['discard', tr('放弃', 'Discard')]] })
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
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : settings.theme === 'paper' ? 'paper' : 'light'
    document.documentElement.lang = settings.language === 'zh' ? 'zh-CN' : 'en'
  }, [dark, settings.theme, settings.language])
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
      await navigate({ path, anchor })
    } catch (reason) {
      if (reason === 'ambiguous-wiki') { setModal('files'); report(tr('找到多个同名文件，请在快速打开中选择。', 'Multiple files match. Choose one in Quick open.')); return }
      if (String(reason) === 'not-authorized') {
        const choice = await ask({ title: tr('授权文档访问', 'Authorize document access'), detail: file,
          choices: [['file', tr('选择文件', 'Choose file')], ['folder', tr('选择所在文件夹', 'Choose containing folder')]] })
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
        const choice = await ask({ title: tr('保存更改？', 'Save changes?'), detail: doc.title,
          choices: [['save', tr('保存', 'Save')], ['discard', tr('放弃修改', 'Discard changes')]] })
        if (!choice) return
        if (choice === 'save') {
          await save(path)
          if (dirty(state().docs[path])) {
            report(state().docs[path]?.missing ? tr('找不到原文件，草稿仍可另存。', 'The original file is unavailable. You can export the draft.') : 'disk-conflict')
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
      if (!await ask({ title: tr('移到回收站？', 'Move to Trash?'), detail: title, choices: [['trash', tr('移到回收站', 'Move to Trash')]] })) return
      const affected = state().tabs.filter((row) => inside(row.path, path)).map((row) => row.path)
      if (affected.some((p) => dirty(state().docs[p])) && !await closeTabs(affected, true)) return
      await native.mutate('trash', path)
      close(affected)
      update((s) => ({ recent: s.recent.filter((entry) => !inside(entry.path, path)), favorites: s.favorites.filter((entry) => !inside(entry.path, path)),
        expanded: s.expanded.filter((entry) => !inside(entry, path)) }))
    } else {
      const creating = action.startsWith('new')
      const typed = await ask({ title: action === 'move' ? tr('移到目录', 'Move to folder') : action === 'rename' ?
        tr('重命名', 'Rename') : action === 'new-file' ? tr('新建 Markdown', 'New Markdown') : tr('新建文件夹', 'New folder'),
        value: action === 'move' ? parent(path) : action === 'rename' ? title : action === 'new-file' ? tr('未命名.md', 'Untitled.md') : '',
        choices: [['submit', tr('确定', 'Confirm')]] })
      if (!typed?.trim()) return
      let name = typed.trim()
      if (action !== 'move' && (/[\\/]/.test(name) || name === '..' || name === '.')) throw new Error(tr('请输入有效名称。', 'Enter a valid name.'))
      if (action === 'new-file' && !/\.(md|markdown)$/i.test(name)) name += '.md'
      if (action === 'rename' && !directory && !/\.(md|markdown)$/i.test(name)) throw new Error(tr('请保留 Markdown 扩展名。', 'Keep a Markdown file extension.'))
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
      { text: tr('新建 Markdown', 'New Markdown'), run: () => safely(fileAction('new-file', item)) },
      { text: tr('新建文件夹', 'New folder'), run: () => safely(fileAction('new-directory', item)) },
    ] : []),
    { text: state().favorites.some((row) => row.path === item.path) ? tr('取消收藏', 'Remove favorite') : tr('收藏', 'Favorite'),
      run: () => update((s) => ({ favorites: s.favorites.some((r) => r.path === item.path) ?
        s.favorites.filter((r) => r.path !== item.path) : [...s.favorites, item] })) },
    { text: tr('在文件管理器中显示', 'Reveal in file manager'), run: () => safely(native.reveal(item.path)) },
    { text: tr('复制路径', 'Copy path'), run: () => safely(navigator.clipboard.writeText(item.path)) },
    { text: tr('复制相对路径', 'Copy relative path'), run: () => {
      const root = state().roots.filter((root) => inside(item.path, root.path)).sort((a, b) => b.path.length - a.path.length)[0]
      safely(navigator.clipboard.writeText(root ? item.path.slice(root.path.length).replace(/^[/\\]/, '') || '.' : item.title))
    } },
    ...(root ? [{ text: tr('关闭工作空间', 'Close workspace'), run: () => update((s) => ({
      roots: s.roots.filter((r) => r.path !== item.path), expanded: s.expanded.filter((p) => !inside(p, item.path)),
    })) }] : [
      { text: tr('重命名…', 'Rename…'), run: () => safely(fileAction('rename', item)) },
      { text: tr('移动…', 'Move…'), run: () => safely(fileAction('move', item)) },
      { text: tr('移到回收站…', 'Move to Trash…'), run: () => safely(fileAction('trash', item)), danger: true },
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
      const page = await ask({ title: tr('PDF 页面设置', 'PDF page setup'), detail: tr('A4 · 输入页边距（毫米，5–40）', 'A4 · Margin in mm (5–40)'),
        value: '14', choices: [['portrait', tr('纵向', 'Portrait')], ['landscape', tr('横向', 'Landscape')]] })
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
        await native.exportText('html', title + '.html', '<!doctype html><html lang="' + settings.language + '"><meta charset="utf-8">' +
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
    { id: 'open', title: tr('打开文件', 'Open file'), key: 'Ctrl+O', run: () => safely(pick(false)) },
    { id: 'folder', title: tr('打开文件夹', 'Open folder'), key: 'Ctrl+Shift+O', run: () => safely(pick(true)) },
    { id: 'files', title: tr('快速打开', 'Quick open'), key: 'Ctrl+P', run: () => setModal('files') },
    { id: 'commands', title: tr('命令面板', 'Command palette'), key: 'Ctrl+Shift+P', run: () => setModal('commands') },
    { id: 'full', title: tr('工作空间搜索', 'Search workspaces'), key: 'Ctrl+Shift+F', run: () => setModal('full') },
    { id: 'find', title: tr('在文档中查找', 'Find in document'), key: 'Ctrl+F', disabled: !doc || mode === 'source' || mode === 'live', run: () => setFind(true) },
    { id: 'close', title: tr('关闭标签', 'Close tab'), key: 'Ctrl+W', disabled: !active, run: () => active && safely(closeTabs([active])) },
    { id: 'reopen', title: tr('恢复关闭的标签', 'Reopen closed tab'), key: 'Ctrl+Shift+T', run: () => {
      const [last, ...rest] = state().closed
      if (last) safely(openDocument(last.path, last.encoding, last.pinned).then(() => update({ closed: rest })))
    } },
    { id: 'next', title: tr('下一标签', 'Next tab'), key: 'Ctrl+Tab', disabled: tabs.length < 2, run: () =>
      selectTab(tabs[(tabs.findIndex((t) => t.path === active) + 1) % tabs.length].path) },
    { id: 'previous', title: tr('上一标签', 'Previous tab'), key: 'Ctrl+Shift+Tab', disabled: tabs.length < 2, run: () =>
      selectTab(tabs[(tabs.findIndex((t) => t.path === active) + tabs.length - 1) % tabs.length].path) },
    { id: 'left', title: tr('切换工作空间栏', 'Toggle workspace sidebar'), key: 'Ctrl+B', run: () => update({ leftOpen: !leftOpen }) },
    { id: 'right', title: tr('切换文档大纲', 'Toggle outline'), key: 'Ctrl+Shift+B', run: () => update({ rightOpen: !rightOpen }) },
    { id: 'immersion', title: tr('切换沉浸模式', 'Toggle focus mode'), key: 'Ctrl+Shift+L', run: () => setImmersive((v) => !v) },
    { id: 'edit', title: tr('切换编辑', 'Toggle editing'), disabled: !doc, run: toggleEdit },
    { id: 'read', title: tr('阅读模式', 'Reading mode'), key: 'Ctrl+1', disabled: !doc || mode === 'read', run: () => safely(setMode('read')) },
    { id: 'source', title: tr('源码模式', 'Source mode'), key: 'Ctrl+2', disabled: !doc || mode === 'read', run: () => safely(setMode('source')) },
    { id: 'split', title: tr('分屏模式', 'Split mode'), key: 'Ctrl+3', disabled: !doc || mode === 'read', run: () => safely(setMode('split')) },
    { id: 'save', title: tr('保存', 'Save'), key: 'Ctrl+S', disabled: !doc, run: () => doc && safely(save(doc.path)) },
    { id: 'print', title: tr('打印预览…', 'Print preview…'), key: 'Ctrl+Shift+I', disabled: !doc, run: () => safely(output('print')) },
    { id: 'pdf', title: tr('导出 PDF…', 'Export PDF…'), disabled: !doc, run: () => safely(output('pdf')) },
    { id: 'fullscreen', title: tr('全屏', 'Fullscreen'), key: 'F11', run: () => {
      if (desktop) safely(getCurrentWindow().isFullscreen().then((v) => getCurrentWindow().setFullscreen(!v)))
    } },
    { id: 'settings', title: tr('设置', 'Settings'), key: 'Ctrl+,', run: () => setModal('settings') },
  ]
  for (const command of commands) if (command.key && isMac) command.key = command.key.replace('Ctrl', 'Cmd')
  const commandRef = useRef(commands)
  commandRef.current = commands
  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || state().installingUpdate) return
      if (event.key === 'Escape' && !questionRef.current) { setImmersive(false); return }
      const stroke = [event.ctrlKey && 'Ctrl', event.metaKey && 'Cmd', event.altKey && 'Alt', event.shiftKey && 'Shift', event.key]
        .filter(Boolean).join('+').toLowerCase()
      const action = commandRef.current.find((command) => !command.disabled &&
        (state().settings.keys[command.id] ?? command.key)?.toLowerCase() === stroke)
      if (action && !questionRef.current) { event.preventDefault(); action.run() }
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
    aria-label={side === 'left' ? tr('调整工作空间栏', 'Resize workspace sidebar') : tr('调整大纲栏', 'Resize outline')}
    aria-orientation="vertical" aria-valuenow={side === 'left' ? left : right}
    onPointerDown={(event) => resize(event, side)} onKeyDown={(event) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return
      event.preventDefault()
      const direction = (event.key === 'ArrowRight' ? 1 : -1) * (side === 'left' ? 1 : -1)
      update({ [side]: Math.min(side === 'left' ? 450 : 420, Math.max(172, (side === 'left' ? left : right) + 12 * direction)) })
    }}/>
  const display = rendered?.path === active ? rendered.value : null
  const viewStyle = {
    '--left': left + 'px', '--right': right + 'px', '--body-size': settings.fontSize + 'px',
    '--body-leading': settings.lineHeight, '--paragraph-gap': settings.paragraphGap + 'px', '--wide-limit': settings.maxWidth + 'px',
    ...(settings.fontFamily ? { '--body-font': settings.fontFamily } : {}),
    ...(settings.codeFont ? { '--mono-font': settings.codeFont } : {}),
    ...(settings.accent ? { '--accent': settings.accent } : {}),
  } as CSSProperties
  return <div className={'app-shell' + (immersive ? ' immersive' : '')} style={viewStyle}>
    <header className="app-bar" inert={installingUpdate}>
      <Leaf size={17}/><span className="app-name">LeafNote</span>
      <Menu label={tr('应用菜单', 'App menu')} items={commands.map((command) => ({ text: command.title, run: command.run, disabled: command.disabled }))}><MenuIcon size={16}/></Menu>
      <span className="bar-gap"/>
      <button className="icon-button" title={tr('切换工作空间栏', 'Toggle workspace sidebar')} onClick={() => update({ leftOpen: !leftOpen })}><PanelLeft size={16}/></button>
      <button className="icon-button" aria-label={tr('后退', 'Back')} onClick={() => go(-1)}><ArrowLeft size={15}/></button>
      <button className="icon-button" aria-label={tr('前进', 'Forward')} onClick={() => go(1)}><ArrowRight size={15}/></button>
      <span className="spacer"/>
      {immersive && <button className="tool-button" onClick={() => setImmersive(false)}>{tr('退出沉浸模式', 'Exit focus mode')}</button>}
      <button className="icon-button" title={tr('切换大纲栏', 'Toggle outline')} onClick={() => update({ rightOpen: !rightOpen })}><PanelRight size={16}/></button>
    </header>
    <div className="workbench" inert={installingUpdate}>
      {leftOpen && !immersive && <><Sidebar changed={changed} pick={(directory) => safely(pick(directory))}
        closeAll={() => safely(closeTabs(tabs.map((tab) => tab.path)))}
        settings={() => setModal('settings')} search={() => setModal('files')}
        open={(path) => { setTarget(null); safely(open(path)) }} items={entries} tr={tr}/>{divider('left')}</>}
      <main className="document-area">
        {!!tabs.length && !immersive && <div className="tabbar" role="tablist" aria-label={tr('文档标签', 'Document tabs')}>
          {tabs.map((item) => <ContextMenu.Root key={item.path}>
            <ContextMenu.Trigger asChild>
              <div className={'tab' + (item.path === active ? ' active' : '')} draggable onDragStart={(event) => {
                dragging.current = item.path; event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', item.title)
              }} onDragOver={(event) => { if (dragging.current) event.preventDefault() }} onDragEnd={() => { dragging.current = '' }}
              onDrop={(event) => {
                event.preventDefault()
                const from = dragging.current
                dragging.current = ''
                if (!from || from === item.path) return
                update((s) => {
                  const dragged = s.tabs.find((x) => x.path === from)
                  if (!dragged) return s
                  const next = s.tabs.filter((t) => t.path !== from)
                  next.splice(s.tabs.findIndex((t) => t.path === item.path), 0, dragged)
                  return { tabs: next }
                })
              }}>
                <button className="tab-label" role="tab" aria-selected={item.path === active} title={item.path}
                  onClick={() => selectTab(item.path)}><FileText size={15}/><span>{item.title}</span>
                  {dirty(docs[item.path]) && <i className="dirty-dot" aria-label={tr('未保存', 'Unsaved')}/>}
                  {item.pinned && <Pin size={12}/>}</button>
                <button className="icon-button tab-close" aria-label={tr('关闭 ', 'Close ') + item.title}
                  onClick={() => safely(closeTabs([item.path]))}><X size={14}/></button>
              </div>
            </ContextMenu.Trigger>
            <ContextMenu.Portal><ContextMenu.Content className="menu">
              <ContextMenu.Item onSelect={() => update((s) => ({ tabs: s.tabs.map((t) => t.path === item.path ? { ...t, pinned: !t.pinned } : t) }))}>
                {item.pinned ? tr('取消固定', 'Unpin tab') : tr('固定标签', 'Pin tab')}
              </ContextMenu.Item>
              <ContextMenu.Item onSelect={() => safely(closeTabs([item.path]))}>{tr('关闭', 'Close')}</ContextMenu.Item>
              <ContextMenu.Item onSelect={() => safely(closeTabs(tabs.filter((tab) => tab.path !== item.path && !tab.pinned).map((tab) => tab.path)))}>
                {tr('关闭其他标签', 'Close other tabs')}</ContextMenu.Item>
              <ContextMenu.Item onSelect={() => commands.find((c) => c.id === 'reopen')!.run()}>{tr('恢复关闭的标签', 'Reopen closed tab')}</ContextMenu.Item>
            </ContextMenu.Content></ContextMenu.Portal>
          </ContextMenu.Root>)}
          <button className="icon-button new-tab" title={tr('打开文件', 'Open file')} onClick={() => safely(pick(false))}><FilePlus2 size={16}/></button>
        </div>}
        {!doc ? <div className="empty">
          <div className="empty-mark"><Leaf size={32}/></div>
          <h1>{active ? tab?.title ?? basename(active) : 'LeafNote'}</h1>
          <p>{active ? fileError || tr('正在打开文档…', 'Opening document…') : tr('在这里阅读你的 Markdown 文件', 'Read your Markdown files here')}</p>
          <div className="empty-actions">
            {active && (fileError || loadError(active)) ?
              <button className="secondary" onClick={() => safely(open(active))}>{tr('重新打开', 'Reopen')}</button> :
              <><button className="secondary" onClick={() => safely(pick(false))}><FilePlus2 size={16}/>{tr('打开文件', 'Open file')}</button>
                <button className="secondary" onClick={() => safely(pick(true))}><FolderOpen size={16}/>{tr('打开文件夹', 'Open folder')}</button></>}
          </div>
          {!active && <button className="drop-hint" onClick={() => safely(pick(false))}>{tr('也可以将文件或文件夹拖到窗口', 'You can also drop a file or folder here')}</button>}
        </div> : <>
          {(doc.conflict || doc.missing) && <div className="conflict-banner" role="alert">
            <span>{doc.missing ? tr('磁盘文件不可用，当前内容仍保留。', 'The disk file is unavailable. Current content is preserved.') :
              tr('磁盘内容已更新，当前修改尚未保存。', 'The disk file changed while you were editing.')}</span>
            {!doc.missing && <>
              <button onClick={() => safely(native.read(doc.path, doc.encoding).then((disk) =>
                ask({ title: tr('比较当前与磁盘版本', 'Compare draft and disk'), detail:
                  tr('当前内容\n', 'Current draft\n') + doc.draft.slice(0, 9000) + tr('\n\n磁盘内容\n', '\n\nOn disk\n') + disk.text.slice(0, 9000), choices: [] })))}>
                {tr('比较', 'Compare')}</button>
              <button onClick={() => safely(ask({ title: tr('放弃当前修改并重新载入？', 'Discard edits and reload?'),
                choices: [['reload', tr('重新载入', 'Reload')]] }).then(async (value) => { if (value) await reload(doc.path) }))}>{tr('重新载入', 'Reload')}</button>
              <button onClick={() => safely(ask({ title: tr('覆盖磁盘内容？', 'Overwrite the disk version?'),
                choices: [['overwrite', tr('覆盖', 'Overwrite')]] }).then(async (value) => { if (value) await save(doc.path, true) }))}>{tr('覆盖', 'Overwrite')}</button>
            </>}
            <button onClick={() => safely(output('markdown'))}>{tr('另存', 'Save as')}</button>
          </div>}
          {failure && mode !== 'source' && <div className="conflict-banner" role="alert" title={failure}>
            {tr('排版失败，仍可使用源码。', 'Formatting failed. The source is still available.')}
            {mode === 'read' ? <button onClick={toggleEdit}>{tr('进入编辑', 'Enter editing')}</button> :
              <button onClick={() => safely(setMode('source'))}>{tr('切换到源码', 'Switch to source')}</button>}
          </div>}
          <DocumentView key={doc.path} doc={doc} rendered={display} dark={dark} target={target} scroller={scroller}
            renderedSource={rendered?.path === doc.path ? rendered.source : undefined}
            find={find} setFind={setFind} resolveWiki={resolveWiki} onLink={(href, source) => safely(link(href, source))}
            nav={(where) => safely(navigate(where))} onPosition={onPosition}
            saving={() => { if (!questionRef.current) safely(save(doc.path)) }} mode={mode} setMode={(value) => safely(setMode(value))}
            toggleEdit={toggleEdit} locked={installingUpdate} hideTools={immersive} tr={tr}
            extras={[
              { text: tr('切换沉浸模式', 'Toggle focus mode'), run: () => setImmersive((value) => !value) },
              { text: tr('保存', 'Save'), run: () => safely(save(doc.path)), disabled: !dirty(doc) || !!doc.conflict },
              { text: tr('文档统计', 'Document statistics'), run: () => {
                const words = display?.words ?? Math.ceil(doc.draft.length / 5)
                void ask({ title: tr('文档统计', 'Document statistics'), detail:
                  tr('字词数 ', 'Words ') + words + tr('\n字符数 ', '\nCharacters ') + [...doc.draft].length +
                  tr('\n行数 ', '\nLines ') + doc.draft.split(/\r\n|\r|\n/).length +
                  tr('\n预计阅读 ', '\nReading time ') + Math.max(1, Math.ceil(words / 240)) + tr(' 分钟', ' min'), choices: [] })
              } },
              { text: tr('复制 Markdown', 'Copy Markdown'), run: () => safely(navigator.clipboard.writeText(doc.draft)) },
              { text: tr('复制纯文本', 'Copy plain text'), run: () => {
                const template = document.createElement('template')
                if (display) template.innerHTML = display.html
                safely(navigator.clipboard.writeText(template.content.textContent ?? doc.draft))
              } },
              { text: tr('复制富文本', 'Copy rich text'), run: () => safely(output('rich')), disabled: printing },
              { text: tr('导出 Markdown…', 'Export Markdown…'), run: () => safely(output('markdown')), disabled: printing },
              { text: tr('导出 HTML…', 'Export HTML…'), run: () => safely(output('html')), disabled: printing },
              { text: tr('导出 PDF…', 'Export PDF…'), run: () => safely(output('pdf')), disabled: printing },
              { text: tr('打印预览…', 'Print preview…'), run: () => safely(output('print')), disabled: printing },
            ]}/>
        </>}
      </main>
      {rightOpen && !immersive && <>{divider('right')}<Outline rendered={display} active={position.heading} progress={doc ? position.progress : 0}
        collapsed={folds} setCollapsed={(id) => setFolds((old) => old.includes(id) ? old.filter((x) => x !== id) : [...old, id])}
        jump={(anchor) => active && safely(navigate({ path: active, anchor }))} tr={tr}/></>}
    </div>
    {modal === 'settings' && <SettingsPanel close={() => setModal(null)} report={report} commands={commands} updater={updater} tr={tr}/>}
    {modal && modal !== 'settings' && <SearchPanel key={modal} mode={modal} tr={tr} commands={commands} close={() => setModal(null)}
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
          <button type="button" className="secondary" onClick={() => answer(null)}>{question.choices.length ? tr('取消', 'Cancel') : tr('关闭', 'Close')}</button>
          {question.choices.map(([key, label]) => <button key={key} type="submit" className="secondary" value={key}>{label}</button>)}
        </footer>
      </form>
    </Modal>}
    {toast && <div className="toast" role="status">{toast}<button className="icon-button" aria-label={tr('关闭提示', 'Dismiss notification')}
      onClick={() => setToast('')}><X size={14}/></button></div>}
  </div>
}
