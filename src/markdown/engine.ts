import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import remarkFrontmatter from 'remark-frontmatter'
import remarkRehype from 'remark-rehype'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import rehypeStringify from 'rehype-stringify'
import GithubSlugger from 'github-slugger'
import { visit } from 'unist-util-visit'
import { emojify } from 'node-emoji'
import { parse } from 'yaml'
import type { Element, Root as HtmlRoot } from 'hast'
import type { Root, PhrasingContent } from 'mdast'

export interface Heading { id: string; level: number; title: string; line: number }
export interface PreviewBlock { firstLine: number; lastLine: number; html: string }
export interface Rendered { html: string; headings: Heading[]; attributes: [string, string][]; words: number; blocks?: PreviewBlock[] }

function plain(node: Element): string {
  return node.children.map((n) => n.type === 'text' ? n.value :
    n.type === 'element' ? n.tagName === 'img' ? String(n.properties.alt ?? '') : plain(n) : '').join('')
}
const alertNames = /^(?:\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION|INFO|ABSTRACT|SUMMARY|TODO|SUCCESS|QUESTION|FAILURE|DANGER|BUG|EXAMPLE|QUOTE)\])([+-])?(?:[ \t]*([^\n]*))?(?:\n|$)/i

function extensions() {
  return (tree: Root) => {
    visit(tree, 'blockquote', (node) => {
      const paragraph = node.children[0]
      const first = paragraph?.type === 'paragraph' ? paragraph.children[0] : undefined
      if (first?.type !== 'text' || paragraph.type !== 'paragraph') return
      const match = alertNames.exec(first.value)
      if (!match) return
      const [, kind, fold, title] = match
      first.value = first.value.slice(match[0].length)
      node.data = { hName: fold ? 'details' : 'aside', hProperties: {
        className: ['callout', 'callout-' + kind.toLowerCase()], ...(fold === '+' ? { open: true } : {}),
      } }
      node.children.unshift({
        type: 'paragraph', data: { hName: fold ? 'summary' : 'div', hProperties: { className: ['callout-title'] } },
        children: [{ type: 'text', value: title || kind.charAt(0).toUpperCase() + kind.slice(1).toLowerCase() }],
      })
    })
    visit(tree, 'text', (node, index, parent) => {
      if (!parent || index === undefined || parent.type === 'link' || parent.type === 'linkReference') return
      const output: PhrasingContent[] = []
      const syntax = /(!?)\[\[([^\]\n]+)\]\]|==([^=\n]+)==|\^([^\s^\n]+)\^|~([^\s~\n]+)~/g
      let start = 0
      for (const match of node.value.matchAll(syntax)) {
        const [whole, embed, wiki, mark, sup, sub] = match
        const offset = match.index
        if (offset > start) output.push({ type: 'text', value: emojify(node.value.slice(start, offset)) })
        if (wiki) {
          const [reference, alias] = wiki.split('|', 2)
          output.push({ type: 'link', url: 'leafnote-wiki/' + encodeURIComponent(reference.trim()),
            data: { hProperties: embed ? { className: ['wiki-embed'] } : {} },
            children: [{ type: 'text', value: alias || reference }] })
        } else {
          output.push({ type: 'emphasis', data: { hName: mark ? 'mark' : sup ? 'sup' : 'sub' },
            children: [{ type: 'text', value: mark || sup || sub || '' }] })
        }
        start = offset + whole.length
      }
      if (!output.length) { node.value = emojify(node.value); return }
      if (start < node.value.length) output.push({ type: 'text', value: emojify(node.value.slice(start)) })
      const children = parent.children as PhrasingContent[]
      children.splice(index, 1, ...output)
      return index + output.length
    })
  }
}
const schema: typeof defaultSchema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), 'aside', 'div', 'mark', 'details', 'summary', 'kbd', 'abbr', 'small', 'sub', 'sup'],
  strip: [...(defaultSchema.strip ?? []), 'style', 'iframe', 'svg', 'object', 'embed'],
  attributes: {
    ...defaultSchema.attributes,
    aside: [['className', 'callout', /^callout-[a-z]+$/]],
    div: [['className', 'callout-title']],
    details: ['open', ['className', 'callout', /^callout-[a-z]+$/]],
    img: [...(defaultSchema.attributes?.img ?? []), 'width', 'height'],
    code: [['className', /^language-./, 'math-inline', 'math-display']],
    a: [...(defaultSchema.attributes?.a ?? []), ['className', 'wiki-embed']],
  },
  protocols: { ...defaultSchema.protocols, href: ['https', 'http', 'mailto'], src: ['https', 'http'] },
}

const syntaxParser = unified().use(remarkParse).use(remarkGfm, { singleTilde: false }).use(remarkFrontmatter).use(remarkMath)
const htmlPipeline = unified().use(extensions).use(remarkRehype, { allowDangerousHtml: true })
  .use(rehypeRaw).use(() => (root: HtmlRoot) => {
    visit(root, 'element', (node) => {
      const key = node.tagName === 'img' ? 'src' : node.tagName === 'a' ? 'href' : null
      if (!key) return
      const value = node.properties[key]
      if (typeof value === 'string' && /^[a-z]:[/\\]/i.test(value)) {
        let decoded = value
        try { decoded = decodeURIComponent(value) } catch { /* leave literal percent signs */ }
        node.properties[key] = 'leafnote-local/' + encodeURIComponent(decoded)
      }
    })
  }).use(rehypeSanitize, schema)
const out = unified().use(rehypeStringify)
const slugify = new GithubSlugger()
const shiki = () => import('shiki/bundle/web')
let loadedHighlighter: ReturnType<Awaited<ReturnType<typeof shiki>>['createHighlighter']> | undefined
const cache = new Map<string, Rendered>()
let weight = 0

export async function renderMarkdown(source: string, dark = false, preview = false): Promise<Rendered> {
  const key = (dark ? '1' : '0') + (preview ? '1' : '0') + source
  const cached = cache.get(key)
  if (cached) { cache.delete(key); cache.set(key, cached); return cached }
  const tree = syntaxParser.parse(source.replace(/^\uFEFF/, ''))
  const ranges = preview ? tree.children.flatMap((node) => {
    if (!node.position || node.type === 'yaml' || node.type === 'definition' || node.type === 'footnoteDefinition') return []
    return [{ firstLine: node.position.start.line, lastLine: node.position.end.line }]
  }) : []
  const metadata = tree.children.find((node) => node.type === 'yaml')
  let attributes: Rendered['attributes'] = []
  if (metadata?.type === 'yaml') {
    try {
      const value: unknown = parse(metadata.value, { maxAliasCount: 0 })
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        attributes = Object.entries(value).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''])
      }
    } catch { attributes = [['YAML', metadata.value]] }
  }
  const html = await htmlPipeline.run(tree) as HtmlRoot
  const headings: Heading[] = []
  const codeBlocks: Element[] = []
  const aliases = new Set<string>()
  let math = false
  slugify.reset()
  visit(html, 'element', (node) => {
    const line = node.position?.start.line
    if (line) node.properties.dataSourceLine = line
    if (/^h[1-6]$/.test(node.tagName)) {
      const title = plain(node)
      const id = slugify.slug(title) || 'section-' + (headings.length + 1)
      node.properties.id = id
      headings.push({ id, title, level: Number(node.tagName[1]), line: line ?? 1 })
    }
    if (node.tagName === 'p') {
      const last = node.children.at(-1)
      const block = last?.type === 'text' ? /(?:^|\s)\^([a-zA-Z0-9-]+)$/.exec(last.value) : null
      if (block && last?.type === 'text' && !aliases.has(block[1])) {
        aliases.add(block[1])
        node.properties.id = '^' + block[1]
        last.value = last.value.slice(0, block.index)
      }
    }
    if (node.tagName === 'code' && Array.isArray(node.properties.className) &&
        node.properties.className.some((c) => c === 'math-inline' || c === 'math-display')) math = true
    if (node.tagName === 'pre' && node.children[0]?.type === 'element') codeBlocks.push(node)
  })
  for (const pre of codeBlocks) {
    const code = pre.children[0] as Element
    const language = (code.properties.className as string[] | undefined)?.find((c) => c.startsWith('language-'))?.slice(9) ?? ''
    if (language === 'math') continue
    if (language) pre.properties.dataLanguage = language
    if (language === 'mermaid') { pre.properties.dataMermaid = true; continue }
    const text = plain(code)
    if (!language || text.length > 40000 || codeBlocks.length > 120) continue
    try {
      const module = await shiki()
      const supported = module.bundledLanguages[language as keyof typeof module.bundledLanguages]
      if (!supported) continue
      const highlighter = await (loadedHighlighter ??= module.createHighlighter({ themes: ['github-light', 'github-dark'], langs: [] }))
      await highlighter.loadLanguage(language as keyof typeof module.bundledLanguages)
      const tokens = highlighter.codeToHast(text, { lang: language, theme: dark ? 'github-dark' : 'github-light' })
      const styled = tokens.children.find((node): node is Element => node.type === 'element')
      if (styled) pre.children = styled.children
    } catch { /* keep the original source */ }
  }
  // Wrap mapped root nodes before KaTeX, which replaces the nodes holding their positions.
  // This also keeps reference links and footnotes resolved with the whole document context.
  const wrappers = new Map<Element, number>()
  if (preview) {
    let index = 0
    html.children = html.children.map((node) => {
      if (node.type !== 'element' || !node.position) return node
      const { start, end } = node.position
      while (ranges[index] && ranges[index].lastLine < start.line) index++
      if (!ranges[index] || ranges[index].firstLine > start.line || end.line > ranges[index].lastLine) return node
      const wrapper: Element = { type: 'element', tagName: 'div', properties: {}, children: [node] }
      wrappers.set(wrapper, index)
      return wrapper
    })
  }
  const output = (math ? await unified().use((await import('rehype-katex')).default, { strict: 'ignore', trust: false }).run(html) : html) as HtmlRoot
  const snippets = new Map<number, string>()
  if (preview) output.children = output.children.flatMap((node) => {
    const i = node.type === 'element' ? wrappers.get(node) : undefined
    if (i === undefined || node.type !== 'element') return [node]
    const content = out.stringify({ type: 'root', children: node.children } as HtmlRoot)
    snippets.set(i, (snippets.get(i) ?? '') + content)
    return node.children as HtmlRoot['children']
  })
  const blocks = preview ? Array.from(snippets, ([index, rendered]) => ({ ...ranges[index], html: rendered })) : undefined
  const words = (source.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[A-Za-z0-9]+(?:['-][A-Za-z0-9]+)*/gu) ?? []).length
  const result = { html: out.stringify(output), headings, attributes, words, blocks }
  const measure = (key: string, value: Rendered) => key.length + value.html.length +
    (value.blocks?.reduce((sum, block) => sum + block.html.length, 0) ?? 0)
  const size = measure(key, result)
  if (size <= 4_000_000) {
    while (cache.size >= 12 || weight + size > 4_000_000) {
      const first = cache.keys().next().value
      if (first === undefined) break
      weight -= measure(first, cache.get(first)!)
      cache.delete(first)
    }
    cache.set(key, result)
    weight += size
  }
  return result
}
