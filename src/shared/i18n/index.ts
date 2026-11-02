import { en } from './en'
import { es } from './es'
import { pt } from './pt'
import { fr } from './fr'
import { de } from './de'
import { it } from './it'

export type TKey = keyof typeof en
export type Dict = Record<TKey, string>
export type Lang = 'en' | 'es' | 'pt' | 'fr' | 'de' | 'it'
export type LangSetting = 'auto' | Lang

// Each language is listed under its own name so people can find theirs in any UI language.
export const LANGUAGES: { code: Lang; label: string }[] = [
  { code: 'es', label: 'Español' },
  { code: 'en', label: 'English' },
  { code: 'pt', label: 'Português' },
  { code: 'fr', label: 'Français' },
  { code: 'de', label: 'Deutsch' },
  { code: 'it', label: 'Italiano' }
]

const DICTS: Record<Lang, Dict> = { en, es, pt, fr, de, it }

export function isLang(value: unknown): value is Lang {
  return typeof value === 'string' && value in DICTS
}

export function isLangSetting(value: unknown): value is LangSetting {
  return value === 'auto' || isLang(value)
}

// "es-CO", "pt_BR", "de" … → the supported language, or English when there is none.
export function resolveLang(setting: LangSetting | undefined, systemLocale: string): Lang {
  if (setting && setting !== 'auto') return setting
  const base = systemLocale.toLowerCase().split(/[-_]/)[0]
  return isLang(base) ? base : 'en'
}

export function translate(lang: Lang, key: TKey, params?: Record<string, string | number>): string {
  const raw = DICTS[lang][key] ?? en[key]
  if (!params) return raw
  return raw.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole))
}

// The catalog stores category names in Spanish (they are also the grouping key), so the
// visible name is looked up here.
const CATEGORY_KEYS: Record<string, TKey> = {
  Mensajería: 'cat.messaging',
  'Redes sociales': 'cat.social',
  Correo: 'cat.mail',
  Video: 'cat.video',
  Productividad: 'cat.productivity',
  Música: 'cat.music',
  Personalizado: 'cat.custom'
}

export function categoryKey(category: string): TKey | null {
  return CATEGORY_KEYS[category] ?? null
}

export function noteKey(catalogId: string, embedMode?: string): TKey | null {
  if (embedMode === 'native') return 'note.native'
  const key = `note.${catalogId}` as TKey
  return key in en ? key : null
}
