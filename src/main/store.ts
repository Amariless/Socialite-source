import Store from 'electron-store'
import { nanoid } from 'nanoid'
import type { AppState, Profile } from '../shared/types'
import { DEFAULT_SETTINGS } from '../shared/types'

function defaultProfiles(): Profile[] {
  const personal: Profile = {
    id: nanoid(8),
    name: 'Personal',
    icon: 'User',
    color: '#6C5CE7',
    services: []
  }
  return [personal]
}

const store = new Store<AppState>({
  name: 'socialite-config',
  defaults: {
    profiles: defaultProfiles(),
    settings: DEFAULT_SETTINGS,
    extensions: [],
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

  const settings = store.get('settings')
  if (settings.sidebarWidth === undefined) {
    store.set('settings.sidebarWidth', DEFAULT_SETTINGS.sidebarWidth)
  }
  if (settings.sidebarCollapsed === undefined) {
    store.set('settings.sidebarCollapsed', DEFAULT_SETTINGS.sidebarCollapsed)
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
