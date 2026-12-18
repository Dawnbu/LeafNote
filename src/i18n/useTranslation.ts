import { useApp } from '../state'
import { locales } from './index'

export function useTranslation() {
  return useApp(s => locales[s.settings.language].tr)
}
