import * as en from './en'
import * as zh from './zh'

export type MessageKey = keyof typeof en.messages
type Messages = Partial<Record<MessageKey, string>>

export function createTranslator(messages: Messages) {
  return (key: MessageKey, values?: Record<string, string | number>) => {
    const text = messages[key] || en.messages[key]
    return values ? text.replace(/\{(\w+)\}/g, (token, name) => String(values[name] ?? token)) : text
  }
}

export function translateError(tr: ReturnType<typeof createTranslator>, reason: string) {
  const code = reason.replace(/^Error: /, '')
  const key = 'error.' + code
  return Object.hasOwn(en.messages, key) ? tr(key as MessageKey) : code
}

function locale(name: string, tag: string, catalog: { messages: Messages; phrases?: Record<string, string> }) {
  return { name, tag, tr: createTranslator(catalog.messages), phrases: catalog.phrases ?? {} }
}

export const locales = {
  zh: locale('简体中文', 'zh-CN', zh),
  en: locale('English', 'en', en),
}
export type Language = keyof typeof locales
export const languages = Object.keys(locales) as Language[]
export const defaultLanguage: Language = 'zh'

export function resolveLanguage(value: unknown): Language {
  if (typeof value !== 'string') return defaultLanguage
  const tag = value.trim().toLowerCase()
  return languages.find(id => id.toLowerCase() === tag || locales[id].tag.toLowerCase() === tag)
    ?? languages.find(id => id === tag.split('-')[0]) ?? defaultLanguage
}
