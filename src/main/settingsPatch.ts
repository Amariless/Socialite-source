import type { AppState } from '../shared/types'
import { DEFAULT_SETTINGS } from '../shared/types'
import store from './store'
import { detectInstalledBrowsers } from './browserDetect'
import { isLangSetting } from '../shared/i18n'
import { sanitizeShortcuts } from '../shared/shortcuts'
import { SEARCH_ENGINES, ZOOM_STEPS, isHexColor, isValidSearchTemplate } from '../shared/browser'

// Último ejecutable elegido a mano con el selector de archivos (ver browser:pick-custom).
let pickedBrowserPath: string | null = null

export function setPickedBrowserPath(path: string): void {
  pickedBrowserPath = path
}

// Solo se aceptan ajustes conocidos y del tipo correcto. `externalBrowserPath` acaba en
// un spawn(), así que además tiene que ser un navegador detectado o uno elegido por el
// usuario con el selector: la interfaz no puede escribir una ruta cualquiera.
export function sanitizeSettingsPatch(raw: unknown): Partial<AppState['settings']> {
  const out: Record<string, unknown> = {}
  if (!raw || typeof raw !== 'object') return out
  const defaults = DEFAULT_SETTINGS as unknown as Record<string, unknown>
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!(key in defaults)) continue
    if (key === 'activeProfileId') {
      if (value === null || (typeof value === 'string' && store.get('profiles').some((p) => p.id === value))) out[key] = value
      continue
    }
    if (key === 'externalBrowserPath') {
      const allowed = new Set([...detectInstalledBrowsers().map((b) => b.path), ...(pickedBrowserPath ? [pickedBrowserPath] : [])])
      if (value === '' || (typeof value === 'string' && allowed.has(value))) out[key] = value
      continue
    }
    if (key === 'language') {
      if (isLangSetting(value)) out[key] = value
      continue
    }
    if (key === 'searchEngine') {
      if (value === 'custom' || SEARCH_ENGINES.some((e) => e.id === value)) out[key] = value
      continue
    }
    if (key === 'customSearchUrl') {
      if (value === '' || isValidSearchTemplate(value)) out[key] = value
      continue
    }
    if (key === 'defaultZoom') {
      if (ZOOM_STEPS.includes(value as number)) out[key] = value
      continue
    }
    if (key === 'newTabBg') {
      if (value === 'default' || value === 'image' || isHexColor(value)) out[key] = value
      continue
    }
    if (key === 'shortcuts') {
      out[key] = sanitizeShortcuts(value)
      continue
    }
    if (key === 'startupTabs') {
      if (value === 'blank' || value === 'restore') out[key] = value
      continue
    }
    // La carpeta de descargas se elige con el selector (downloads:pick-folder); desde la
    // interfaz solo se puede volver a la de por defecto.
    if (key === 'downloadFolder') {
      if (value === '') out[key] = value
      continue
    }
    if (key === 'cacheLimitMB') {
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100_000) out[key] = Math.round(value)
      continue
    }
    if (typeof value === typeof defaults[key] && (typeof value !== 'object' || value === null || !Array.isArray(value))) out[key] = value
  }
  return out as Partial<AppState['settings']>
}
