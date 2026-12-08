import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'

export interface Opened { path: string; title: string; directory: boolean }
export interface Entry extends Opened { modified: number }
export interface DiskDocument { path: string; title: string; text: string; encoding: string; revision: string }
export interface Hit { path: string; title: string; line: number | null; column: number | null; preview: string; score: number }

export const desktop = isTauri()
const unavailable = () => Promise.reject(new Error('desktop-required'))
export const native = {
  pick: (directory: boolean) => desktop ? invoke<Opened[]>('pick', { directory }) : unavailable(),
  incoming: () => desktop ? invoke<Opened[]>('incoming') : Promise.resolve([]),
  list: (path: string, ignored: string[]) => invoke<Entry[]>('list_directory', { path, ignored }),
  read: (path: string, encoding?: string) => invoke<DiskDocument>('read_document', { path, encoding }),
  save: (document: DiskDocument, text: string, revision = document.revision) =>
    invoke<DiskDocument>('save_document', { path: document.path, text, revision, encoding: document.encoding }),
  resolve: (source: string, reference: string) => invoke<string>('resolve_link', { source, reference }),
  image: async (source: string, reference: string) => {
    const bytes = new Uint8Array(await invoke<ArrayBuffer>('read_image', { source, reference }))
    const delimiter = bytes.indexOf(0)
    return new Blob([bytes.slice(delimiter + 1)], { type: new TextDecoder().decode(bytes.slice(0, delimiter)) })
  },
  watch: (paths: string[]) => desktop ? invoke('watch_paths', { paths }) : Promise.resolve(),
  mutate: (action: string, path: string, target?: string) => invoke<string | null>('mutate_file', { action, path, target }),
  reveal: (path: string) => invoke('reveal', { path }),
  openUrl: (url: string) => desktop ? invoke('open_url', { url }) : Promise.resolve(window.open(url, '_blank', 'noopener,noreferrer')),
  search: (id: string, query: string, full: boolean, roots: string[], external: string[], ignored: string[]) =>
    invoke('start_search', { id, query, full, roots, external, ignored }),
  cancel: (id: string) => invoke('cancel_search', { id }),
  load: () => desktop ? invoke<unknown>('load_session') : Promise.resolve(null),
  persist: (session: unknown) => desktop ? invoke('store_session', { session }) : Promise.resolve(),
  importSettings: () => invoke<unknown>('import_settings'),
  exportText: (kind: string, name: string, text: string) => invoke<boolean>('export_text', { kind, name, text }),
  print: (name: string, pdf: boolean, landscape: boolean, margin: number) =>
    invoke<boolean>('print_document', { name, pdf, landscape, margin }),
  on: <T>(event: string, fn: (payload: T) => void) =>
    desktop ? listen<T>(event, ({ payload }) => fn(payload)) : Promise.resolve(() => {}),
}

export const basename = (p: string) => p.split(/[/\\]/).filter(Boolean).at(-1) ?? p
export const parent = (p: string) => p.slice(0, p.lastIndexOf(p.includes('\\') ? '\\' : '/')) || '/'
export const join = (p: string, name: string) => p.replace(/[/\\]$/, '') + (p.includes('\\') ? '\\' : '/') + name
export const inside = (child: string, root: string) =>
  child === root || child.startsWith(root.replace(/[/\\]$/, '') + (root.includes('\\') ? '\\' : '/'))
export function localRef(reference: string) {
  try { return decodeURIComponent(reference) } catch { return reference }
}
