import { expect, test, type Page } from '@playwright/test'

async function openFixture(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(page.locator('.empty')).toBeVisible()
  await page.evaluate(async (modulePath) => {
    const { update } = await import(modulePath)
    const tabs = Array.from({ length: 12 }, (_, i) => ({ path: '/' + i, title: 'Document-' + i + '.md' }))
    const text = ['# 标题', '## 一、一个包含 English 和中文的长标题（10 分钟速读版）',
      '### ' + 'longIdentifier'.repeat(6), '正文。'.repeat(1800), '## 二、倒数第二节', '段落', '## 三、最后一节', '结束'].join('\n\n')
    const docs = Object.fromEntries(tabs.map(tab => [tab.path, { ...tab, text, draft: text }]))
    update({ tabs, active: tabs[0].path, docs, right: 172 })
  }, '/src/state.ts')
  await expect(page.locator('article h2')).toHaveCount(3)
}

test('tab dragging works without HTML drag events, scrolls at the edge and keeps the active document', async ({ page }) => {
  await openFixture(page)
  await page.evaluate(() => document.addEventListener('dragstart', event => event.preventDefault()))
  const tabs = page.getByRole('tab')
  const bar = page.getByRole('tablist')
  const first = (await tabs.nth(0).boundingBox())!
  const second = (await tabs.nth(1).boundingBox())!
  const bounds = (await bar.boundingBox())!
  const y = first.y + first.height / 2
  await page.mouse.move(second.x + 25, y)
  await page.mouse.down()
  await page.mouse.move(first.x + 12, y, { steps: 8 })
  await page.mouse.up()
  await expect(tabs.first()).toHaveText('Document-1.md')
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true')
  await page.mouse.move(first.x + 25, y)
  await page.mouse.down()
  await page.mouse.move(bounds.x + bounds.width - 4, y, { steps: 10 })
  await expect.poll(() => bar.evaluate(el => el.scrollWidth - el.scrollLeft - el.clientWidth)).toBeLessThan(2)
  await page.mouse.up()
  await expect(tabs.last()).toHaveText('Document-1.md')
  await expect(page.locator('[data-sidebar-section="open"] .tree-row').last()).toHaveText('Document-1.md')
  await tabs.last().click()
  await expect(tabs.last()).toHaveAttribute('aria-selected', 'true')
})

test('outline wraps long headings, aligns siblings and tracks headings at the end of the page', async ({ page }) => {
  await openFixture(page)
  const outline = page.locator('.outline-scroll')
  const labels = outline.locator('.outline-row > button:not(.icon-button)')
  await expect(labels).toHaveCount(5)
  for (const width of [1280, 680]) {
    await page.setViewportSize({ width, height: 760 })
    expect(await labels.evaluateAll(nodes => nodes.every(el => el.scrollWidth <= el.clientWidth + 1))).toBe(true)
    expect(await labels.evaluateAll(nodes => nodes[1].getBoundingClientRect().left === nodes[3].getBoundingClientRect().left)).toBe(true)
    expect(await outline.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  }
  await page.locator('.reader-scroll').evaluate(el => { el.scrollTop = el.scrollHeight })
  await expect(labels.last()).toHaveAttribute('aria-current', 'location')
  await labels.nth(3).click()
  await expect(labels.nth(3)).toHaveAttribute('aria-current', 'location')
  await labels.last().click()
  await expect(labels.last()).toHaveAttribute('aria-current', 'location')
  await page.locator('.reader-scroll').evaluate(el => { el.scrollTop = 0 })
  await expect(labels.first()).toHaveAttribute('aria-current', 'location')
})
