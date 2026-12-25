import Store from 'electron-store'
import { app } from 'electron'
import { nanoid } from 'nanoid'
import type { AppState, Profile } from '../shared/types'
import { DEFAULT_SETTINGS } from '../shared/types'
import { recoverDamagedConfig } from './configRecovery'

function defaultProfiles(): Profile[] {
  const personal: Profile = {
    id: nanoid(8),
    name: 'Personal',
    defaultName: true,
    icon: 'User',
    color: '#6C5CE7',
    services: []
  }
  return [personal]
}

// Antes de abrirlo: con el archivo dañado, electron-store lanza y la app no llegaba a arrancar.
export const configRecovery = recoverDamagedConfig(app.getPath('userData'), 'socialite-config')

const store = new Store<AppState>({
  name: 'socialite-config',
  defaults: {
    profiles: defaultProfiles(),
    settings: DEFAULT_SETTINGS,
    extensions: [],
    customServices: [],
    version: 1
  }
})

// Migra perfiles guardados con versiones antiguas de Socialite: de emoji (campo
// `emoji`) a icono real (campo `icon`), y rellena ajustes nuevos que no existían
// todavía cuando se guardó la configuración.
function migrate(): void {
  const profiles = store.get('profiles') as Array<Profile & { emoji?: string }>
  let changed = false
  const migrated = profiles.map((p) => {
    if (!p.icon) {
      changed = true
      const { emoji: _drop, ...rest } = p
      return { ...rest, icon: 'User' }
    }
    return p
  })
  if (changed) store.set('profiles', migrated as Profile[])
  // Perfiles guardados antes de existir `defaultName`: el que sigue llamándose "Personal" cuenta como no renombrado.
  const current0 = store.get('profiles')
  if (current0.some((p) => p.defaultName === undefined && p.name === 'Personal')) {
    store.set('profiles', current0.map((p) => (p.defaultName === undefined && p.name === 'Personal' ? { ...p, defaultName: true } : p)))
  }

  const settings = store.get('settings')
  // Una configuración guardada antes de existir la bienvenida es de alguien que ya usa la app.
  if (settings.welcomeDone === undefined) store.set('settings.welcomeDone', true)
  if (settings.sidebarWidth === undefined) {
    store.set('settings.sidebarWidth', DEFAULT_SETTINGS.sidebarWidth)
  }
  if (settings.sidebarCollapsed === undefined) {
    store.set('settings.sidebarCollapsed', DEFAULT_SETTINGS.sidebarCollapsed)
  }
  // Ajuste retirado (la actualización ya no usa una carpeta local): se limpia el residuo.
  if ('devFolderPath' in settings) {
    store.delete('settings.devFolderPath' as never)
  }
  if (settings.dnd.days === undefined) {
    store.set('settings.dnd.days', DEFAULT_SETTINGS.dnd.days)
  }
  if (settings.focusUntil === undefined) store.set('settings.focusUntil', 0)
  if (settings.tabSleepMinutes === undefined) {
    store.set('settings.tabSleepMinutes', DEFAULT_SETTINGS.tabSleepMinutes)
  }
  for (const k of ['shortcuts', 'alwaysOnTop', 'autoBackup'] as const) {
    if (settings[k] === undefined) store.set(`settings.${k}`, DEFAULT_SETTINGS[k])
  }
  if (settings.hibernateAfterMinutes === undefined) {
    store.set('settings.hibernateAfterMinutes', DEFAULT_SETTINGS.hibernateAfterMinutes)
  }
  // Ajuste retirado en 0.3.3 (cargaba todas las redes al abrir): se limpia el residuo.
  if ('loadNotifyingInBackground' in settings) store.delete('settings.loadNotifyingInBackground' as never)
  if (settings.browserDarkMode === undefined) store.set('settings.browserDarkMode', 'off')
  if (settings.focusOnNotificationClick === undefined) {
    store.set('settings.focusOnNotificationClick', DEFAULT_SETTINGS.focusOnNotificationClick)
  }
  if (settings.language === undefined) store.set('settings.language', DEFAULT_SETTINGS.language)
  if (settings.cacheLimitMB === undefined) store.set('settings.cacheLimitMB', DEFAULT_SETTINGS.cacheLimitMB)
  if (settings.externalBrowserPath === undefined) {
    store.set('settings.externalBrowserPath', DEFAULT_SETTINGS.externalBrowserPath)
  }
  // Ajustes del navegador (1.1): los que falten se rellenan con su valor por defecto.
  for (const k of ['searchEngine', 'customSearchUrl', 'searchSuggestions', 'showBookmarksBar', 'saveHistory', 'startupTabs', 'askDownloadLocation', 'downloadFolder', 'newTabBg', 'newTabClock', 'newTabFrequent', 'defaultZoom'] as const) {
    if (settings[k] === undefined) store.set(`settings.${k}`, DEFAULT_SETTINGS[k])
  }
  if (store.get('customServices') === undefined) {
    store.set('customServices', [])
  }

  // Gmail se quitó del catálogo: Google bloquea a propósito el inicio de sesión dentro
  // de cualquier navegador embebido, sin vía legítima para evitarlo. Se limpian las
  // instancias que quedaran en perfiles guardados.
  const current = store.get('profiles')
  if (current.some((p) => p.services.some((s) => s.catalogId === 'gmail'))) {
    store.set(
      'profiles',
      current.map((p) => ({ ...p, services: p.services.filter((s) => s.catalogId !== 'gmail') }))
    )
  }
}

migrate()

// Asegura que siempre haya un perfil activo válido.
export function ensureActiveProfile(): void {
  const state = store.store
  const profiles = state.profiles
  if (profiles.length === 0) {
    const fresh = defaultProfiles()
    store.set('profiles', fresh)
    store.set('settings.activeProfileId', fresh[0].id)
    return
  }
  const active = state.settings.activeProfileId
  if (!active || !profiles.some((p) => p.id === active)) {
    store.set('settings.activeProfileId', profiles[0].id)
  }
}

export default store
