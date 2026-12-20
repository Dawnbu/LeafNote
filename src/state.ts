import { create } from 'zustand'
import { defaultLanguage, resolveLanguage, type Language } from './i18n'
import { basename, inside, native, type DiskDocument, type Opened } from './desktop'
import { normalizeSidebarOrder, type SidebarSection } from './sidebar-order'

export type EditMode = 'live' | 'source' | 'split'
export type Mode = 'read' | EditMode
export type Layout = 'standard' | 'wide' | 'full'
export const lightPapers = ['white', 'ivory', 'wheat', 'sepia'] as const
export const darkPapers = ['ink', 'coal'] as const
export interface Settings {
  language: Language; theme: 'system' | 'light' | 'dark'; layout: Layout
  lightPaper: typeof lightPapers[number]; darkPaper: typeof darkPapers[number]
  fontSize: number; lineHeight: number; paragraphGap: number; maxWidth: number
  fontFamily: string; codeFont: string; css: string; accent: string; autosave: boolean
  remoteImages: boolean; wrapCode: boolean; lineNumbers: boolean; sort: 'name' | 'modified'
  ignored: string[]; keys: Record<string, string>
}
export const defaults: Settings = {
  language: defaultLanguage, theme: 'system', lightPaper: 'wheat', darkPaper: 'ink',
  layout: 'standard', fontSize: 19, lineHeight: 1.9,
  paragraphGap: 16, maxWidth: 1120, fontFamily: '', codeFont: '', css: '', accent: '',
  autosave: false, remoteImages: false, wrapCode: false, lineNumbers: false, sort: 'name',
  ignored: ['.git', 'node_modules', 'target', 'dist', 'build'], keys: {},
}
export function validateSettings(value: unknown): Settings {
  const v = value && typeof value === 'object' ? value as Partial<Settings> : {}
  const paperTheme = String(v.theme) === 'paper'
  const choice = <T extends string>(input: unknown, choices: readonly T[], fallback: T) => choices.includes(input as T) ? input as T : fallback
  const number = (input: unknown, min: number, max: number, fallback: number) =>
    typeof input === 'number' && Number.isFinite(input) ? Math.min(max, Math.max(min, input)) : fallback
  const string = (input: unknown, limit = 150) => typeof input === 'string' ? input.slice(0, limit) : ''
  return {
    language: resolveLanguage(v.language),
    // Earlier sessions stored the warm reading palette as a standalone theme.
    theme: paperTheme ? 'light' : choice(v.theme, ['system', 'light', 'dark'], defaults.theme),
    lightPaper: paperTheme ? 'sepia' : choice(v.lightPaper, lightPapers, defaults.lightPaper),
    darkPaper: choice(v.darkPaper, darkPapers, defaults.darkPaper),
    layout: choice(v.layout, ['standard', 'wide', 'full'], defaults.layout),
    fontSize: number(v.fontSize, 12, 28, defaults.fontSize), lineHeight: number(v.lineHeight, 1.3, 2.5, defaults.lineHeight),
    paragraphGap: number(v.paragraphGap, 4, 32, defaults.paragraphGap), maxWidth: number(v.maxWidth, 520, 2000, 1120),
    fontFamily: string(v.fontFamily), codeFont: string(v.codeFont), css: string(v.css, 40000),
    accent: /^#[0-9a-f]{6}$/i.test(v.accent ?? '') ? v.accent! : '',
    autosave: v.autosave === true, remoteImages: v.remoteImages === true, wrapCode: v.wrapCode === true,
    lineNumbers: v.lineNumbers === true, sort: choice(v.sort, ['name', 'modified'], 'name'),
    ignored: Array.isArray(v.ignored) ? v.ignored.filter((s) => typeof s === 'string').slice(0, 100) : defaults.ignored,
    keys: v.keys && typeof v.keys === 'object' ? Object.fromEntries(Object.entries(v.keys).filter(([, key]) =>
      typeof key === 'string' && key.length <= 48)) : {},
  }
}

export interface Position { heading: string; offset: number; top: number }
export interface Tab { path: string; title: string; encoding?: string; pinned?: boolean }
export interface Document extends DiskDocument { draft: string; conflict?: boolean; missing?: boolean }
export interface Session {
  version: 1; roots: Opened[]; tabs: Tab[]; active: string | null; expanded: string[];
  positions: Record<string, Position>; bookmarks: Record<string, Position>; favorites: Opened[]; recent: Opened[];
  settings: Settings; left: number; right: number; leftOpen: boolean; rightOpen: boolean;
  sidebarOrder: SidebarSection[]; sidebarOrderVersion: 2
  drafts: Record<string, { text: string; revision: string; encoding: string }>
}
interface State extends Session {
  docs: Record<string, Document>; closed: Tab[]; ready: boolean
  editing: Partial<Record<string, EditMode>>
  installingUpdate: boolean
}
const base: Session = {
  version: 1, roots: [], tabs: [], active: null, expanded: [], positions: {}, bookmarks: {}, favorites: [], recent: [],
  settings: defaults, left: 264, right: 248, leftOpen: true, rightOpen: true, drafts: {},
  sidebarOrder: normalizeSidebarOrder(null), sidebarOrderVersion: 2,
}
export const useApp = create<State>(() => ({ ...base, docs: {}, closed: [], ready: false, editing: {}, installingUpdate: false }))
export const state = useApp.getState
export const update = useApp.setState
const errors = new Map<string, string>()
let persistence = Promise.resolve<unknown>(undefined)
let timer: ReturnType<typeof setTimeout> | undefined
let opening = 0
const saves = new Map<string, Promise<void>>()

export const dirty = (doc?: Document) => !!doc && doc.draft !== doc.text
export function toggleFavorite(item: Opened) {
  update(s => ({ favorites: s.favorites.some(row => row.path === item.path) ?
    s.favorites.filter(row => row.path !== item.path) : [...s.favorites, item] }))
}
export function touch(item: Opened) {
  update((s) => ({ recent: [item, ...s.recent.filter((x) => x.path !== item.path)].slice(0, 40) }))
}
function snapshot(): Session {
  const { docs, closed: _closed, ready: _ready, editing: _editing, installingUpdate: _update, ...saved } = state()
  const drafts = { ...saved.drafts }
  for (const doc of Object.values(docs)) {
    if (dirty(doc)) drafts[doc.path] = { text: doc.draft, revision: doc.revision, encoding: doc.encoding }
    else delete drafts[doc.path]
  }
  return { ...saved, drafts }
}
export function flush() {
  clearTimeout(timer)
  if (!state().ready) return persistence
  const saved = snapshot()
  persistence = persistence.catch(() => {}).then(() => native.persist(saved))
  return persistence
}
export async function flushBeforeInstall() {
  // Saves that fail leave their drafts in memory. Persist those drafts as well.
  await Promise.allSettled(saves.values())
  await flush()
}
export async function waitForSave(path: string) { await saves.get(path)?.catch(() => {}) }
useApp.subscribe((next, prev) => {
  if (!next.ready || !prev.ready) return
  clearTimeout(timer)
  timer = setTimeout(() => { void flush().catch(console.error) }, 300)
})
export async function initialize() {
  const raw = await native.load() as Partial<Session> | null
  if (raw?.version === 1) {
    const entries = (items: unknown) => Array.isArray(items) ? items.filter((item) =>
      item && typeof item.path === 'string' && typeof item.title === 'string') : []
    const tabs: Tab[] = entries(raw.tabs).map(({ path, title, encoding, pinned }: Tab) => ({ path, title, encoding, pinned }))
    update({ ...base, roots: entries(raw.roots), tabs, favorites: entries(raw.favorites),
      recent: entries(raw.recent), active: tabs.find((tab) => tab.path === raw.active)?.path ?? tabs[0]?.path ?? null,
      expanded: Array.isArray(raw.expanded) ? raw.expanded.filter((x) => typeof x === 'string') : [],
      positions: raw.positions && typeof raw.positions === 'object' ? raw.positions : {},
      bookmarks: raw.bookmarks && typeof raw.bookmarks === 'object' ? raw.bookmarks : {},
      drafts: raw.drafts && typeof raw.drafts === 'object' ? raw.drafts : {},
      settings: validateSettings(raw.settings),
      left: Math.max(174, Math.min(450, Number(raw.left) || base.left)),
      right: Math.max(170, Math.min(420, Number(raw.right) || base.right)),
      leftOpen: raw.leftOpen !== false, rightOpen: raw.rightOpen !== false,
      sidebarOrder: normalizeSidebarOrder(raw.sidebarOrder, raw.sidebarOrderVersion),
    })
  }
  update({ ready: true })
}
export function activate(path: string) {
  opening++
  update({ active: path })
  touch({ path, title: state().tabs.find(tab => tab.path === path)?.title ?? basename(path), directory: false })
}
export async function loadDocument(path: string, encoding?: string) {
  try {
    const doc = await native.read(path, encoding)
    const old = state().docs[doc.path]
    const recovered = state().drafts[doc.path]
    const draft = dirty(old) ? old!.draft : recovered?.text ?? doc.text
    const expected = dirty(old) ? old!.revision : recovered?.revision
    update((s) => {
      const drafts = { ...s.drafts }
      delete drafts[doc.path]
      return { drafts, docs: { ...s.docs, [doc.path]: { ...doc, draft,
        revision: draft !== doc.text ? expected ?? doc.revision : doc.revision,
        conflict: draft !== doc.text && !!expected && expected !== doc.revision } } }
    })
    errors.delete(path)
    return doc
  } catch (e) {
    errors.set(path, String(e))
    if (state().docs[path]) update((s) => ({ docs: { ...s.docs, [path]: { ...s.docs[path], missing: true } } }))
    throw e
  }
}
export const loadError = (path: string) => errors.get(path)
export async function openDocument(path: string, encoding?: string, pinned = false) {
  const existing = state().tabs.find((tab) => tab.path === path)
  if (existing && state().docs[path] && !encoding) { activate(path); return path }
  const request = ++opening
  const doc = await loadDocument(path, encoding ?? existing?.encoding)
  update((s) => ({
    tabs: s.tabs.some((tab) => tab.path === doc.path) ?
      s.tabs.map((tab) => tab.path === doc.path ? { ...tab, encoding: doc.encoding } : tab) :
      [...s.tabs, { path: doc.path, title: doc.title, encoding: doc.encoding, pinned }],
    active: request === opening ? doc.path : s.active,
  }))
  touch({ path: doc.path, title: doc.title, directory: false })
  return doc.path
}
export async function accept(items: Opened[]) {
  const roots = items.filter((x) => x.directory)
  for (const item of roots) {
    update((s) => s.roots.some((root) => root.path === item.path) ? {} :
      { roots: [...s.roots, item], expanded: [...new Set([...s.expanded, item.path])] })
    touch(item)
  }
  for (const item of items.filter((x) => !x.directory)) await openDocument(item.path)
}
export function changeDraft(path: string, draft: string) {
  update((s) => s.editing[path] && s.docs[path] && !s.installingUpdate ?
    { docs: { ...s.docs, [path]: { ...s.docs[path], draft } } } : {})
}
export function setDocumentMode(path: string, mode: Mode) {
  update((s) => {
    if (!s.docs[path] || s.installingUpdate) return s
    const editing = { ...s.editing }
    if (mode === 'read') delete editing[path]
    else editing[path] = mode
    return { editing }
  })
}
export async function save(path: string, overwrite = false): Promise<void> {
  const pending = saves.get(path)
  if (pending) await pending
  const doc = state().docs[path]
  if (state().installingUpdate || !dirty(doc) || (doc.conflict && !overwrite) || doc.missing) return
  const task = (async () => {
    try {
      const expected = overwrite ? (await native.read(path, doc.encoding)).revision : doc.revision
      const saved = await native.save(doc, doc.draft, expected)
      update((s) => !s.docs[path] ? {} : { docs: { ...s.docs, [path]: { ...saved, draft: s.docs[path].draft } } })
    } catch (e) {
      if (String(e) === 'disk-conflict') update((s) => !s.docs[path] ? {} :
        { docs: { ...s.docs, [path]: { ...s.docs[path], conflict: true } } })
      throw e
    }
  })()
  saves.set(path, task)
  try { await task } finally { if (saves.get(path) === task) saves.delete(path) }
}
export async function reload(path: string) {
  const disk = await native.read(path, state().docs[path]?.encoding)
  update((s) => ({ docs: { ...s.docs, [path]: { ...disk, draft: disk.text } } }))
}
export async function discardDraft(path: string) {
  const doc = state().docs[path]
  if (!doc) return
  if (doc.conflict && !doc.missing) { await reload(path); return }
  update((s) => s.docs[path] ? { docs: { ...s.docs, [path]: { ...s.docs[path], draft: s.docs[path].text } } } : s)
}
export function close(paths: string[]) {
  opening++
  update((s) => {
    const removed = new Set(paths)
    const tabs = s.tabs.filter((tab) => !removed.has(tab.path))
    const docs = { ...s.docs }
    const drafts = { ...s.drafts }
    const editing = { ...s.editing }
    for (const path of paths) { delete docs[path]; delete drafts[path]; delete editing[path] }
    const index = s.tabs.findIndex((tab) => tab.path === s.active)
    return { tabs, docs, drafts, editing, active: s.active && removed.has(s.active) ? tabs[Math.min(index, tabs.length - 1)]?.path ?? null : s.active,
      closed: [...s.tabs.filter((tab) => removed.has(tab.path)), ...s.closed].slice(0, 30) }
  })
}
export function rewritePaths(source: string, target: string) {
  const map = (p: string) => inside(p, source) ? target + p.slice(source.length) : p
  const item = <T extends { path: string; title: string }>(row: T): T => {
    const path = map(row.path)
    return path === row.path ? row : { ...row, path, title: basename(path) }
  }
  const keys = <T,>(record: Record<string, T>) => Object.fromEntries(Object.entries(record).map(([p, v]) => [map(p), v]))
  opening++
  update((s) => ({
    active: s.active ? map(s.active) : null, tabs: s.tabs.map(item), closed: s.closed.map(item),
    roots: s.roots.map(item), expanded: s.expanded.map(map), recent: s.recent.map(item), favorites: s.favorites.map(item),
    docs: Object.fromEntries(Object.values(s.docs).map((doc) => [map(doc.path), item(doc)])),
    positions: keys(s.positions), bookmarks: keys(s.bookmarks), drafts: keys(s.drafts), editing: keys(s.editing),
  }))
}
