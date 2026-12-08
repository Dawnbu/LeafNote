import { describe, expect, it } from 'vitest'
import { renderMarkdown } from '../src/markdown/engine'
import { outlineTree } from '../src/navigation'
import { restoreLineEndings } from '../src/editor'

describe('Markdown pipeline', () => {
  it('uses unique Chinese anchors and preserves source positions for navigation', async () => {
    const result = await renderMarkdown('# 标题\n\n内容\n\n### 重复\n\n### 重复\n\n## 下一节')
    expect(result.headings.map(({ id, line }) => [id, line])).toEqual([
      ['标题', 1], ['重复', 5], ['重复-1', 7], ['下一节', 9],
    ])
    expect(outlineTree(result.headings)[0].children).toHaveLength(3)
    expect(result.html).toContain('id="重复-1"')
    expect(result.html).toContain('data-source-line="3"')
  })
  it('renders real extension nodes while stripping active HTML', async () => {
    const input = [
      '---', 'title: 设计', 'tags: [文档]', '---', '', '# 设计', '', '$x^2$', '',
      '> [!NOTE] 设计原则', '> 保持简单。', '', '==高亮== and H~2~O and x^2^ :smile:',
      '', '<details><summary>展开</summary>内容</details>', '', '[[外部#标题|链接]]', '',
      '![图](<D:/图片/测试.png>)', '', '<script>throw Error()</script>', '',
      '<img src="image.png" onerror="alert(1)">', '', '[危险](javascript:alert%281%29)',
    ].join('\n')
    const result = await renderMarkdown(input)
    expect(result.attributes).toContainEqual(['title', '设计'])
    for (const value of ['class="katex"', 'callout-title', '<mark>', '<sup>', '<sub>', '😄', '<details', 'leafnote-wiki/', 'leafnote-local/']) {
      expect(result.html).toContain(value)
    }
    expect(result.html).not.toMatch(/<script|onerror=|javascript:/)
  })
  it('keeps Shiki spans and prepares Mermaid for deferred rendering', async () => {
    const input = ['# Test', '', '~~~js', 'const x = 1', '~~~', '', '~~~mermaid', 'graph LR; A-->B', '~~~'].join('\n')
    const result = await renderMarkdown(input, true)
    expect(result.html).toContain('class="line"')
    expect(result.html).toContain('style="color:')
    expect(result.html).toContain('data-mermaid')
  })
  it('maps hydrated preview content to source blocks without changing reader output', async () => {
    const input = [
      '# Design', '', '[reference][file]', '', '| A | B |', '| --- | --- |', '| 1 | 2 |', '',
      '$$', 'E=mc^2', '$$', '', '![图](diagram.png)', '', '~~~mermaid', 'graph LR; A-->B', '~~~', '',
      '[file]: Design.md', '', '<img src="image.png" onerror="alert(1)">',
    ].join('\r\n')
    const reading = await renderMarkdown(input)
    const { blocks, html } = await renderMarkdown(input, false, true)
    expect(reading.blocks).toBeUndefined()
    expect(html).toBe(reading.html)
    for (const [firstLine, lastLine, markup] of [
      [1, 1, '<h1'], [3, 3, 'reference</a>'], [5, 7, '<table'], [9, 11, 'katex-display'],
      [13, 13, 'src="diagram.png"'], [15, 17, 'data-mermaid'],
    ] as const) {
      expect(blocks?.find((block) => block.firstLine === firstLine && block.lastLine === lastLine)?.html).toContain(markup)
    }
    expect(blocks?.some((block) => block.html.includes('onerror='))).toBe(false)
  })
})
describe('editor line endings', () => {
  it('preserves CRLF and mixed separators when replacing a line', () => {
    expect(restoreLineEndings('a\r\nb\r\n', 'a\nB\n')).toBe('a\r\nB\r\n')
    expect(restoreLineEndings('a\r\nb\nc\r', 'a\nB\nc\n')).toBe('a\r\nB\nc\r')
  })
})
