import { expect, test } from 'vitest'
import { createTranslator, languages, locales, translateError, type MessageKey } from '../src/i18n'
import { messages as en } from '../src/i18n/en'
import { messages as zh } from '../src/i18n/zh'
import { validateSettings } from '../src/state'

test('Chinese and English have matching keys and placeholders', () => {
  expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort())
  const tokens = (text: string) => text.match(/\{\w+\}/g)?.sort() ?? []
  for (const key of Object.keys(en) as MessageKey[]) {
    expect(zh[key].trim(), key).not.toBe('')
    expect(tokens(zh[key]), key).toEqual(tokens(en[key]))
  }
})

test('saved codes and language tags survive settings import', () => {
  for (const language of languages) {
    expect(validateSettings({ language }).language).toBe(language)
    expect(validateSettings({ language: locales[language].tag }).language).toBe(language)
  }
  expect(validateSettings({ language: 'EN-US' }).language).toBe('en')
  expect(validateSettings({ language: 'unknown' }).language).toBe('zh')
})

test('partial translations fall back to English and substitute user text once', () => {
  const tr = createTranslator({ 'common.save': '保存' })
  expect(tr('common.save')).toBe('保存')
  expect(tr('tabs.closeNamed', { title: '$& {title}.md' })).toBe('Close $& {title}.md')
  expect(tr('search.count', { count: 0 })).toBe('Results 0')
  expect(translateError(locales.zh.tr, 'Error: invalid-name')).toBe(zh['error.invalid-name'])
  expect(translateError(tr, 'OS error 32')).toBe('OS error 32')
})
