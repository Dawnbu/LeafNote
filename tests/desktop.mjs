import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium, expect } from '@playwright/test'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'

if (process.platform !== 'win32') throw new Error('This smoke test drives the Windows WebView2 runtime.')
const base = await mkdtemp(join(tmpdir(), 'leafnote-qa-'))
const root = join(base, 'Project Docs')
const folder = join(root, 'Architecture')
const another = join(base, 'Personal Notes')
const design = join(folder, 'Design.md')
const external = join(base, 'Study-Notes.md')
const linked = join(folder, '中文 文档 #1.md')
await Promise.all([mkdir(folder, { recursive: true }), mkdir(another)])
const fixture = [
  '# 系统设计文档', 'Architecture & Technical Design', '---',
  '## 1. 项目概述', '本项目采用模块化的系统架构，围绕核心业务能力展开设计。\r\n各模块之间保持独立，通过统一接口进行通信与协作。',
  '> [!TIP] 设计原则\r\n> 保持系统简单、可靠、易于维护和扩展。',
  '## 2. 系统架构', '~~~mermaid\r\ngraph LR\r\nClient --> Service --> Storage\r\n~~~',
  '### 2.1 核心模块', '| 模块 | 职责 | 说明 |\r\n| --- | --- | --- |\r\n| Reader | 文档渲染 | 专注阅读体验 |\r\n| Workspace | 文件管理 | 支持多个工作空间 |',
  '### 2.2 数据流转', '公式 $E=mc^2$。', '~~~js\r\nconst answer = 42\r\n~~~',
  '## 3. 功能设计', '![LeafNote](diagram.png)', '[中文链接](%E4%B8%AD%E6%96%87%20%E6%96%87%E6%A1%A3%20%231.md#中文标题)',
  '### 3.1 接口设计', '接口。'.repeat(180), '### 3.2 数据模型', '数据。'.repeat(180),
  '## 4. 部署方案', '部署。'.repeat(300), '## 5. 总结', '查找专用关键词。'.repeat(70),
].join('\r\n\r\n')
await Promise.all([
  writeFile(design, fixture), writeFile(external, '# 外部笔记\n\n真实文件来自另一目录。\n'),
  writeFile(linked, '# 中文标题\n\n跨文件定位。\n'), writeFile(join(folder, 'Overview.md'), '# Overview'),
  writeFile(join(folder, 'Flow.md'), '# Flow'), writeFile(join(root, 'README.md'), '# Project Docs'),
  writeFile(join(folder, 'diagram.png'), await readFile('src-tauri/icons/icon.png')),
  mkdir(join(root, 'Development')), mkdir(join(root, 'References')),
])
const large = process.env.LEAFNOTE_QA_LARGE === '1'
if (large) {
  for (let group = 0; group < 100; group++) {
    await Promise.all(Array.from({ length: 100 }, (_, index) =>
      writeFile(join(another, 'Note-' + (group * 100 + index) + '.md'), '# Performance fixture\n' + 'A short line. '.repeat(32))))
  }
  for (const size of [1, 5]) {
    const paragraph = 'A paragraph made of repeated local words. '.repeat(64) + '\n\n'
    await writeFile(join(another, size + 'MB.md'), '# Large document ' + size + '\n\n' +
      paragraph.repeat(Math.ceil(size * 1024 * 1024 / paragraph.length)))
  }
}

const freePort = () => new Promise((resolvePort, reject) => {
  const server = createServer()
  server.once('error', reject)
  server.listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolvePort(port)) })
})
const executable = resolve(process.env.LEAFNOTE_TEST_EXE ?? 'src-tauri/target/debug/leafnote.exe')
let processHandle
let browser
let launchCount = 0
async function launch(args, workspaceName = '工作空间') {
  const port = await freePort()
  const url = 'http://127.0.0.1:' + port
  const env = { ...process.env, LEAFNOTE_TEST_DATA: join(base, 'session'),
    WEBVIEW2_USER_DATA_FOLDER: join(base, 'webview-' + ++launchCount),
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=' + port }
  processHandle = spawn(executable, args, { env, stdio: 'inherit', windowsHide: false })
  for (let i = 0; i < 120; i++) {
    if (processHandle.exitCode !== null) throw new Error('LeafNote exited during launch')
    try { if ((await fetch(url + '/json/version')).ok) break } catch {}
    await delay(250)
  }
  browser = await chromium.connectOverCDP(url)
  const context = browser.contexts()[0]
  const page = context.pages()[0] ?? await context.waitForEvent('page')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  page.on('pageerror', (error) => console.error('Page error:', error))
  page.on('response', (response) => { if (response.status() >= 400) console.error('HTTP', response.status(), response.url()) })
  page.on('requestfailed', (request) => console.error('Request failed:', request.url(), request.failure()))
  page.on('console', (message) => { if (message.type() === 'error') console.error('Browser:', message.text()) })
  await expect(page.getByRole('complementary', { name: workspaceName })).toBeVisible({ timeout: 30000 })
  return page
}
async function stop() {
  await browser?.close()
  browser = undefined
  if (processHandle?.exitCode === null) {
    const stopped = once(processHandle, 'exit')
    processHandle.kill()
    await stopped
  }
  processHandle = undefined
}
try {
  let page = await launch([root, another, external, design])
  await expect(page.getByRole('tab', { name: 'Design.md' })).toHaveAttribute('aria-selected', 'true', { timeout: 30000 })
  await expect(page.getByRole('tab', { name: 'Study-Notes.md' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Project Docs', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Personal Notes', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Architecture', exact: true }).click()
  await expect(page.locator('.tree').getByRole('button', { name: 'Design.md', exact: true })).toBeVisible()
  await expect(page.locator('.markdown-body h1')).toHaveText('系统设计文档', { timeout: 35000 })
  await expect(page.locator('.diagram svg')).toHaveCount(1, { timeout: 30000 })
  await expect(page.locator('.diagram svg')).toContainText('Client')
  await page.mouse.move(10, 10)
  await page.screenshot({ path: join(base, 'light.png') })
  await page.locator('.appearance-trigger').click()
  await page.getByRole('button', { name: '浅色', exact: true }).click()
  await page.getByRole('button', { name: '暖棕', exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(page.locator('html')).toHaveAttribute('data-paper', 'sepia')
  await page.screenshot({ path: join(base, 'sepia.png') })

  await page.keyboard.press('Control+f')
  await page.getByRole('textbox', { name: '在文档中查找' }).fill('系统架构')
  await expect(page.locator('.find-bar span')).toContainText('/ 2')
  await page.getByRole('button', { name: '关闭查找' }).click()

  await page.keyboard.press('Control+Shift+f')
  await page.getByPlaceholder('搜索正文').fill('查找专用关键词')
  await expect(page.getByRole('option').first()).toContainText('Design.md')
  await page.getByRole('option').first().click()
  await expect(page.locator('progress')).not.toHaveAttribute('value', '0')

  await expect(page.locator('.katex')).toHaveCount(1)
  await expect(page.locator('img[alt="LeafNote"]')).toHaveJSProperty('complete', true)
  await page.getByRole('link', { name: '中文链接' }).click()
  await expect(page.locator('.markdown-body h1')).toHaveText('中文标题')
  await page.getByRole('tab', { name: 'Design.md' }).click()
  await expect(page.locator('.markdown-body h1')).toHaveText('系统设计文档')
  await expect(page.getByRole('tab', { name: 'Design.md' })).toHaveCount(1)

  const sidebarSections = page.locator('[data-sidebar-section]')
  await expect(sidebarSections.first()).toHaveAttribute('data-sidebar-section', 'open')
  const openFiles = page.getByRole('region', { name: '当前打开' })
  await expect(openFiles.getByRole('button', { name: 'Design.md', exact: true })).toHaveAttribute('aria-current', 'true')
  const firstTab = await page.getByRole('tab', { name: 'Study-Notes.md' }).boundingBox()
  const secondTab = await page.getByRole('tab', { name: 'Design.md' }).boundingBox()
  await page.mouse.move(firstTab.x + firstTab.width / 2, firstTab.y + firstTab.height / 2)
  await page.mouse.down()
  await page.mouse.move(secondTab.x + secondTab.width / 2, secondTab.y + secondTab.height / 2, { steps: 12 })
  await expect(page.locator('.tab[data-drop]')).toHaveCount(1)
  await page.mouse.up()
  await expect(page.getByRole('tab').first()).toHaveText('Design.md')
  await expect(page.getByRole('tab').first()).toHaveAttribute('aria-selected', 'true')
  await expect(openFiles.locator('.tree-row').first()).toHaveText('Design.md')
  await openFiles.getByRole('button', { name: 'Study-Notes.md', exact: true }).click()
  await expect(page.getByRole('tab', { name: 'Study-Notes.md' })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('tab', { name: 'Design.md' }).click()
  const grip = await page.getByRole('button', { name: '调整当前打开位置' }).boundingBox()
  const workspace = await sidebarSections.nth(1).locator('header').boundingBox()
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
  await page.mouse.down()
  await page.mouse.move(grip.x + grip.width / 2, workspace.y + workspace.height - 4, { steps: 15 })
  await page.mouse.up()
  await expect(sidebarSections.nth(1)).toHaveAttribute('data-sidebar-section', 'open')
  await expect(page.locator('.cm-content')).toHaveCount(0)
  await page.keyboard.press('Control+2')
  await expect(page.locator('.cm-content')).toHaveCount(0)
  const edit = page.getByRole('button', { name: '编辑', exact: true })
  const read = page.getByRole('button', { name: '返回阅读', exact: true })
  await page.locator('article h2').filter({ hasText: '部署方案' }).evaluate((el) => el.scrollIntoView())
  await edit.click()
  await expect(page.locator('.cm-activeLine')).toHaveText('## 4. 部署方案')
  await expect(page.locator('.cm-live-block').first()).toBeAttached()
  await expect(page.locator('.cm-activeLine')).toBeInViewport()
  await read.click()
  await expect(page.locator('article h2').filter({ hasText: '部署方案' })).toBeInViewport()
  await page.locator('article p').filter({ hasText: '部署。' }).click({ position: { x: 100, y: 12 } })
  const offset = await page.evaluate(() => window.getSelection().anchorOffset)
  assert.ok(offset > 0)
  await edit.click()
  await expect(page.locator('.cm-activeLine')).toContainText('部署。')
  await expect.poll(() => page.evaluate(() => window.getSelection().anchorOffset)).toBe(offset)
  await read.click()
  await expect(page.locator('article h2').filter({ hasText: '部署方案' })).toBeInViewport()
  await page.locator('.reader-scroll').evaluate((el) => { el.scrollTop = 0 })
  await edit.click()
  await expect(page.getByRole('button', { name: '实时预览' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.cm-live-block table')).toBeVisible()
  await expect(page.locator('.cm-live-block .katex')).toBeVisible()
  await expect(page.locator('.cm-live-block img[alt="LeafNote"]')).toHaveJSProperty('complete', true)
  await page.locator('.cm-live-block').filter({ hasText: 'Client' }).scrollIntoViewIfNeeded()
  await expect(page.locator('.cm-live-block .diagram svg')).toContainText('Client', { timeout: 30000 })
  await page.screenshot({ path: join(base, 'live-preview.png') })
  await page.locator('.cm-live-block table').click()
  await expect(page.locator('.cm-content')).toContainText('| 模块 | 职责 | 说明 |')
  await page.locator('.cm-content').press('Control+Home')
  await page.keyboard.insertText('临时草稿 ')
  await read.click()
  await page.getByRole('dialog').getByRole('button', { name: '取消', exact: true }).click()
  await expect(page.locator('.cm-content')).toContainText('临时草稿 ')
  await read.click()
  await page.getByRole('dialog').getByRole('button', { name: '放弃修改', exact: true }).click()
  await expect(page.locator('.markdown-body h1')).toHaveText('系统设计文档')
  assert.equal(await readFile(design, 'utf8'), fixture)

  await edit.click()
  await page.getByRole('button', { name: '源码', exact: true }).click()
  const editor = page.locator('.cm-content')
  await expect(editor).toBeVisible()
  await editor.press('Control+Home')
  await page.keyboard.insertText('本地修改 ')
  await writeFile(design, fixture.replace('系统设计文档', '外部更新'))
  await expect(page.getByRole('alert')).toContainText('磁盘内容已更新', { timeout: 12000 })
  await page.getByRole('button', { name: '重新载入', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '重新载入', exact: true }).click()
  await read.click()
  await expect(page.locator('.markdown-body h1')).toHaveText('外部更新')

  await edit.click()
  await page.getByRole('button', { name: '源码', exact: true }).click()
  await editor.press('Control+Home')
  await page.keyboard.insertText('已保存\r\n\r\n')
  await page.keyboard.press('Control+s')
  await expect(page.locator('.tab.active .dirty-dot')).toHaveCount(0)
  assert.ok((await readFile(design, 'utf8')).startsWith('已保存\r\n\r\n'))
  await read.click()
  await page.getByRole('button', { name: '设置', exact: true }).click()
  await page.getByRole('combobox', { name: '主题', exact: true }).selectOption('dark')
  await page.getByRole('button', { name: '关于', exact: true }).click()
  const { version } = JSON.parse(await readFile('package.json', 'utf8'))
  await expect(page.getByRole('dialog').getByText('v' + version, { exact: true })).toBeVisible()
  const update = expect(page.getByRole('button', { name: '更新', exact: true }))
  if (process.env.LEAFNOTE_TEST_SIGNED === '1') await update.toBeEnabled()
  else await update.toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.locator('aside.outline').getByRole('button', { name: '4. 部署方案', exact: true }).click()
  await expect(page.getByRole('button', { name: '4. 部署方案', exact: true })).toHaveAttribute('aria-current', 'location', { timeout: 15000 })
  await expect.poll(async () => JSON.parse(await readFile(join(base, 'session', 'session.json'), 'utf8')).positions[design]?.heading).toBe('4-部署方案')
  await page.screenshot({ path: join(base, 'dark.png') })
  await page.locator('.bookmark-button').click()
  await expect.poll(async () => JSON.parse(await readFile(join(base, 'session', 'session.json'), 'utf8')).bookmarks[design]?.heading).toBe('4-部署方案')

  await stop()
  page = await launch([])
  await expect(page.locator('[data-sidebar-section]').nth(1)).toHaveAttribute('data-sidebar-section', 'open')
  await expect(page.getByRole('tab').first()).toHaveText('Design.md')
  await expect(page.locator('.cm-content')).toHaveCount(0)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('.resume')).toContainText('4. 部署方案')
  await page.locator('.appearance-trigger').click()
  await page.getByRole('button', { name: '浅色', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-paper', 'sepia')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tab', { name: 'Study-Notes.md' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Design.md' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('button', { name: '4. 部署方案', exact: true })).toHaveAttribute('aria-current', 'location', { timeout: 15000 })
  assert.equal(await readFile(external, 'utf8'), '# 外部笔记\n\n真实文件来自另一目录。\n')
  if (large) {
    await page.keyboard.press('Control+Shift+f')
    await page.getByPlaceholder('搜索正文').fill('missing phrase within performance fixture')
    const cancel = page.getByRole('button', { name: '取消搜索' })
    await expect(cancel).toBeVisible()
    const cancelAt = performance.now()
    await cancel.click()
    await expect(cancel).toHaveCount(0, { timeout: 1000 })
    console.log('Search cancellation control:', Math.round(performance.now() - cancelAt), 'ms')
    await page.keyboard.press('Escape')
    for (const size of [1, 5]) {
      await page.keyboard.press('Control+p')
      const started = performance.now()
      await page.getByPlaceholder('输入文件名或路径').fill(size + 'MB.md')
      await page.getByRole('option', { name: new RegExp(size + 'MB.md') }).first().click({ timeout: 15000 })
      await expect(page.locator('.markdown-body h1')).toHaveText('Large document ' + size, { timeout: 30000 })
      console.log(size + 'MB search and render:', Math.round(performance.now() - started), 'ms')
    }
    await page.getByRole('tab', { name: 'Study-Notes.md' }).click()
    await expect(page.locator('.markdown-body h1')).toHaveText('外部笔记')
  }
  const closeAll = page.getByRole('button', { name: '全部关闭', exact: true })
  await page.getByRole('tab', { name: 'Study-Notes.md' }).click()
  await page.getByRole('button', { name: '编辑', exact: true }).click()
  await expect(page.locator('.cm-content')).toBeFocused()
  await page.keyboard.insertText('未保存 ')
  await closeAll.click()
  await expect(page.getByRole('dialog')).toContainText('Study-Notes.md')
  await page.getByRole('dialog').getByText('取消').click()
  await expect(page.locator('.cm-content')).toContainText('未保存 ')
  await expect(page.getByRole('tab', { name: 'Design.md' })).toBeVisible()
  await page.getByRole('tab', { name: 'Design.md' }).click()
  await expect.poll(async () => {
    const saved = JSON.parse(await readFile(join(base, 'session', 'session.json'), 'utf8'))
    return saved.active === design && saved.drafts[external]?.text.startsWith('未保存 ')
  }).toBe(true)
  await stop()
  page = await launch([])
  await expect(page.getByRole('tab', { name: 'Design.md' })).toHaveAttribute('aria-selected', 'true')
  const restoredCloseAll = page.getByRole('button', { name: '全部关闭', exact: true })
  await restoredCloseAll.click()
  await expect(page.getByRole('dialog')).toContainText('Study-Notes.md')
  await page.getByRole('dialog').getByText('放弃').click()
  await expect(page.getByRole('tab')).toHaveCount(0)
  await expect(restoredCloseAll).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Project Docs', exact: true })).toBeVisible()
  assert.equal(await readFile(external, 'utf8'), '# 外部笔记\n\n真实文件来自另一目录。\n')
  await page.getByRole('button', { name: '设置', exact: true }).click()
  await page.getByRole('combobox', { name: '语言', exact: true }).selectOption('en')
  await page.keyboard.press('Escape')
  await expect.poll(async () => JSON.parse(await readFile(join(base, 'session', 'session.json'), 'utf8')).settings.language).toBe('en')
  await stop()
  page = await launch([], 'Workspace')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.getByRole('button', { name: 'Project Docs', exact: true })).toBeVisible()
  console.log('Windows desktop smoke passed. Screenshots and fixtures:', base)
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0]
  await page?.screenshot({ path: join(base, 'failure.png') }).catch(() => {})
  console.error('Diagnostics:', base)
  throw error
} finally {
  await stop()
}
