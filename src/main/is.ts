import { app } from 'electron'
import { join } from 'path'

// "npm run dev" y la app instalada comparten el mismo nombre de app ("socialite"), así
// que por defecto usarían la MISMA carpeta de datos de usuario (~/.config/socialite):
// ahí viven las cookies/IndexedDB de cada red social, WhatsApp incluido. Si un proceso
// de desarrollo corre cerca en el tiempo de la app instalada, ambos compiten por el
// mismo bloqueo de esos datos — lo suficiente para dejar una sesión real en un estado
// inconsistente que WhatsApp interpreta como "hay que volver a vincular el QR", aunque
// los datos en disco sigan intactos. Aislamos los datos de desarrollo en su propia
// carpeta para no volver a tocar nunca la sesión real del usuario mientras probamos.
if (!app.isPackaged) {
  app.setPath('userData', join(app.getPath('userData'), '..', 'socialite-dev'))
}

export const is = {
  dev: !!process.env['ELECTRON_RENDERER_URL'] || process.env.NODE_ENV === 'development'
}
