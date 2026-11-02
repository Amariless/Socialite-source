import { app } from 'electron'
import { resolveLang, translate, type TKey } from '../shared/i18n'
import { getSettings } from './settings'

// Traducción para lo que muestra el proceso principal (bandeja, diálogos, notificaciones,
// menú contextual de las páginas), con el idioma elegido en Ajustes.
export function tr(key: TKey, params?: Record<string, string | number>): string {
  return translate(resolveLang(getSettings().language, app.getLocale()), key, params)
}
