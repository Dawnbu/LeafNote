import { useEffect, useRef, useState, type RefObject } from 'react'
import { Copy, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import DOMPurify from 'dompurify'
import { native, localRef } from '../desktop'
import { state, useApp, type Settings } from '../state'
import { locales } from '../i18n'
import { render } from './client'

export function linkParts(href: string) {
  if (href.startsWith('leafnote-local/')) return { file: localRef(href.slice(15)), anchor: '', wiki: false }
  if (href.startsWith('leafnote-wiki/')) {
    const decoded = localRef(href.slice('leafnote-wiki/'.length))
    const [file, ...anchor] = decoded.split('#')
    return { file, anchor: anchor.join('#'), wiki: true }
  }
  const index = href.indexOf('#')
  return { file: localRef(index < 0 ? href : href.slice(0, index)), anchor: localRef(index < 0 ? '' : href.slice(index + 1)), wiki: false }
}
export const remote = (url: string) => /^https?:\/\//i.test(url)
export function findAnchor(container: ParentNode, anchor: string) {
  const ids = Array.from(container.querySelectorAll<HTMLElement>('[id]'))
  return ids.find((e) => e.id === anchor) ?? ids.find((e) => e.id === 'user-content-' + anchor) ??
    ids.find((e) => e.textContent?.trim().toLowerCase() === anchor.trim().toLowerCase())
}
async function imageBlob(path: string, reference: string) {
  const blob = await native.image(path, localRef(reference))
  if (blob.type !== 'image/svg+xml') return blob
  const cleaned = DOMPurify.sanitize(await blob.text(), {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ['style', 'foreignObject', 'image', 'animate', 'set', 'use'],
    FORBID_ATTR: ['style', 'href', 'xlink:href'],
  })
  return new Blob([cleaned], { type: 'image/svg+xml' })
}
const asDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result))
  reader.onerror = reject
  reader.readAsDataURL(blob)
})
function protectImages(html: string) {
  const template = document.createElement('template')
  template.innerHTML = html
  for (const image of template.content.querySelectorAll('img')) {
    const src = image.getAttribute('src')
    image.removeAttribute('src')
    image.removeAttribute('srcset')
    if (src) image.dataset.resource = src
  }
  return template.content
}
let diagrams: Promise<typeof import('mermaid')['default']> | undefined
let serialDiagram = Promise.resolve()
let id = 0
async function draw(target: HTMLElement, dark: boolean) {
  const original = target.textContent ?? ''
  const task = serialDiagram.then(async () => {
    const mermaid = await (diagrams ??= import('mermaid').then((module) => module.default))
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true,
      secure: ['secure', 'securityLevel', 'startOnLoad', 'maxTextSize', 'maxEdges', 'suppressErrorRendering', 'htmlLabels', 'flowchart'],
      htmlLabels: false, theme: dark ? 'dark' : 'neutral', flowchart: { htmlLabels: false } })
    const result = await mermaid.render('leafnote-diagram-' + ++id, original)
    const div = document.createElement('div')
    div.className = 'diagram'
    div.innerHTML = DOMPurify.sanitize(result.svg, {
      USE_PROFILES: { svg: true, svgFilters: true }, FORBID_TAGS: ['foreignObject', 'a', 'image'],
    })
    if (target.parentNode) target.replaceWith(div)
  })
  serialDiagram = task.catch(() => {})
  try { await task } catch { target.dataset.diagramError = 'true' }
}

export type WikiResolver = (file: string, source: string) => Promise<string>
interface HydrateOptions {
  settings: Settings; dark: boolean; exporting?: boolean; signal?: AbortSignal
  resolveWiki: WikiResolver; lineage?: string[]; urls?: string[]
}
export async function hydrate(root: HTMLElement, html: string, path: string, opts: HydrateOptions) {
  if (opts.signal?.aborted) return
  const { tr } = locales[opts.settings.language]
  root.replaceChildren(protectImages(html))
  for (const table of root.querySelectorAll('table')) {
    const wrapper = document.createElement('div')
    wrapper.className = 'table-scroll'
    table.replaceWith(wrapper)
    wrapper.append(table)
  }
  const images = Array.from(root.querySelectorAll('img[data-resource]'), async (image) => {
    const ref = (image as HTMLImageElement).dataset.resource!
    const missing = () => {
      const label = document.createElement('span')
      label.className = 'image-placeholder'
      label.textContent = (image as HTMLImageElement).alt || ref
      label.title = tr('reader.imageUnavailable')
      label.dataset.imageReference = ref
      image.replaceWith(label)
    }
    try {
      if (remote(ref)) {
        if (!opts.settings.remoteImages) { missing(); return }
        image.setAttribute('referrerpolicy', 'no-referrer')
        image.setAttribute('src', ref)
      } else if (ref.startsWith('leafnote-local/') || !/^[a-z][a-z\d+.-]*:/i.test(ref) || /^[a-z]:[/\\]/i.test(ref)) {
        const reference = ref.startsWith('leafnote-local/') ? ref.slice(15) : ref
        const blob = await imageBlob(path, reference)
        if (opts.signal?.aborted) return
        const url = opts.exporting ? await asDataUrl(blob) : URL.createObjectURL(blob)
        if (!opts.exporting) opts.urls?.push(url)
        image.setAttribute('src', url)
      } else { missing() }
    } catch { missing() }
  })
  const embeds = Array.from(root.querySelectorAll<HTMLAnchorElement>('a.wiki-embed'), async (node) => {
    const href = node.getAttribute('href') ?? ''
    const { file, anchor } = linkParts(href)
    const lineage = opts.lineage ?? [path]
    try {
      if (/\.(png|jpe?g|avif|webp|svg|gif|bmp)$/i.test(file)) {
        const blob = await imageBlob(path, file)
        if (opts.signal?.aborted) return
        const image = document.createElement('img')
        image.alt = node.textContent ?? ''
        image.src = opts.exporting ? await asDataUrl(blob) : URL.createObjectURL(blob)
        if (!opts.exporting) opts.urls?.push(image.src)
        node.replaceWith(image)
        return
      }
      const target = file ? await opts.resolveWiki(file, path) : path
      if (lineage.length >= 5 || lineage.includes(target)) throw new Error('embed-cycle')
      const doc = await native.read(target, state().tabs.find((t) => t.path === target)?.encoding)
      const content = await render(doc.text, opts.dark)
      if (opts.signal?.aborted) return
      const section = document.createElement('section')
      section.className = 'embedded'
      section.dataset.sourceDocument = target
      await hydrate(section, content.html, target, { ...opts, lineage: [...lineage, target] })
      if (anchor) {
        const start = findAnchor(section, anchor)
        if (!start) throw new Error('missing-anchor')
        const nodes: Element[] = [start]
        if (/^H[1-6]$/.test(start.tagName)) {
          let next = start.nextElementSibling
          while (next && (!/^H[1-6]$/.test(next.tagName) || next.tagName > start.tagName)) {
            nodes.push(next)
            next = next.nextElementSibling
          }
        }
        section.replaceChildren(...nodes)
      }
      node.parentElement?.tagName === 'P' && node.parentElement.childNodes.length === 1 ?
        node.parentElement.replaceWith(section) : node.replaceWith(section)
    } catch { node.classList.add('unresolved-embed'); node.title = tr('reader.embedUnavailable') }
  })
  const targets = Array.from(root.querySelectorAll<HTMLElement>('pre[data-mermaid]'))
  if (opts.exporting) await Promise.all(targets.map((target) => draw(target, opts.dark)))
  else if (targets.length) {
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) {
        observer.unobserve(entry.target)
        if (!opts.signal?.aborted) void draw(entry.target as HTMLElement, opts.dark)
      }
    }, { rootMargin: '260px' })
    opts.signal?.addEventListener('abort', () => observer.disconnect(), { once: true })
    targets.forEach((target) => observer.observe(target))
  }
  await Promise.allSettled([...images, ...embeds])
  if (!opts.exporting && !opts.signal?.aborted) {
    for (const link of root.querySelectorAll<HTMLAnchorElement>('a[href]')) {
      if (link.dataset.destination) continue
      link.dataset.destination = link.getAttribute('href')!
      link.setAttribute('href', '#')
    }
  }
}

// Keep the document, scroll position and loaded resources intact when switching languages.
function updateReaderLabels(root: HTMLElement, language: Settings['language']) {
  const { tr } = locales[language]
  root.querySelectorAll<HTMLElement>('.copy-code').forEach(el => { el.textContent = tr('reader.copy') })
  root.querySelectorAll<HTMLElement>('.image-placeholder').forEach(el => { el.title = tr('reader.imageUnavailable') })
  root.querySelectorAll<HTMLElement>('.unresolved-embed').forEach(el => { el.title = tr('reader.embedUnavailable') })
}

export function Reader({ path, html, dark, reader, resolveWiki, onLink, onReady }: {
  path: string; html: string; dark: boolean; reader: RefObject<HTMLElement | null>
  resolveWiki: WikiResolver; onLink: (href: string, source: string) => void; onReady: () => void
}) {
  const settings = useApp((s) => s.settings)
  const { tr } = locales[settings.language]
  const [zoom, setZoom] = useState<{ url?: string; svg?: string; title: string } | null>(null)
  const [scale, setScale] = useState(1)
  const [copy, setCopy] = useState(false)
  const opts = useRef(settings)
  opts.current = settings
  useEffect(() => {
    const element = reader.current
    if (!element) return
    const urls: string[] = []
    const controller = new AbortController()
    const settings = opts.current
    void hydrate(element, html, path, { settings, dark, resolveWiki, urls, signal: controller.signal }).then(() => {
      if (!controller.signal.aborted && opts.current.language !== settings.language) updateReaderLabels(element, opts.current.language)
    })
    onReady()
    return () => { controller.abort(); urls.forEach((url) => URL.revokeObjectURL(url)) }
  }, [path, html, settings.remoteImages, dark, reader, resolveWiki, onReady])
  useEffect(() => {
    if (reader.current) updateReaderLabels(reader.current, settings.language)
  }, [reader, settings.language])
  return <>
    <article ref={reader} className={'markdown-body' + (settings.wrapCode ? ' wrap-code' : '') + (settings.lineNumbers ? ' number-code' : '')}
      onClick={(event) => {
        const element = event.target as Element
        const source = element.closest<HTMLElement>('[data-source-document]')?.dataset.sourceDocument ?? path
        const anchor = element.closest('a[href]')
        if (anchor) {
          event.preventDefault()
          onLink((anchor as HTMLAnchorElement).dataset.destination ?? anchor.getAttribute('href')!, source)
          return
        }
        const image = element.closest('img')
        const svg = element.closest('.diagram')?.querySelector('svg')
        const placeholder = element.closest<HTMLElement>('[data-image-reference]')
        if (placeholder && !remote(placeholder.dataset.imageReference!)) {
          window.dispatchEvent(new CustomEvent('leafnote-authorize-folder'))
        }
        if (image?.src || svg) { setScale(1); setZoom({ url: image?.src, svg: svg?.outerHTML, title: image?.alt || 'LeafNote' }) }
      }} onPointerOver={(event) => {
        const pre = (event.target as Element).closest('pre')
        if (!pre || pre.querySelector('button') || pre.dataset.mermaid) return
        const button = document.createElement('button')
        button.className = 'copy-code'
        button.textContent = tr('reader.copy')
        button.onclick = () => {
          void navigator.clipboard.writeText(pre.querySelector('code')?.textContent ?? '').then(() => {
            setCopy(true)
            setTimeout(() => setCopy(false), 1200)
          })
        }
        pre.append(button)
      }} />
    {copy && <div className="toast" role="status"><Copy size={14}/>{tr('reader.copied')}</div>}
    <Dialog.Root open={!!zoom} onOpenChange={(open) => !open && setZoom(null)}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay"/>
        <Dialog.Content className="modal zoom-modal">
          <Dialog.Title>{zoom?.title}</Dialog.Title>
          <div className="zoom-tools">
            <button onClick={() => setScale((v) => Math.max(.25, v / 1.25))}>−</button>
            <output>{Math.round(scale * 100)}%</output>
            <button onClick={() => setScale((v) => Math.min(5, v * 1.25))}>+</button>
            <button onClick={() => setScale(1)}>100%</button>
            {zoom?.url && <button onClick={() => {
              const link = document.createElement('a')
              link.href = zoom.url!
              link.download = zoom.title
              link.click()
            }}>{tr('reader.saveOriginal')}</button>}
            <Dialog.Close className="icon-button" aria-label={tr('common.close')}><X size={16}/></Dialog.Close>
          </div>
          <div className="zoom-scroll">
            {zoom?.url ? <img src={zoom.url} style={{ width: scale === 1 ? undefined : (scale * 100) + '%' }} alt={zoom.title}/> :
              <div className="diagram" style={{ width: (scale * 100) + '%' }} dangerouslySetInnerHTML={{ __html: zoom?.svg ?? '' }}/>}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </>
}
