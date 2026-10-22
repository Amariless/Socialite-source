import store from './store'

// electron-store relee y parsea el JSON del disco en cada get(); los ajustes se consultan
// por cada petición de red (bloqueo de rastreadores, permisos), así que se guardan en
// memoria y se refrescan solo cuando cambian.
let settingsCache = store.get('settings')
store.onDidChange('settings', (next) => {
  if (next) settingsCache = next
})
export function getSettings(): typeof settingsCache {
  return settingsCache
}
