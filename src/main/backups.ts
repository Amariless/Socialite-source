import { app, shell } from 'electron'
import { join } from 'path'
import { mkdir, readdir, rm } from 'fs/promises'
import store from './store'
import { getSettings } from './settings'
import { writeAtomic } from './atomicWrite'
import { BACKUPS_KEPT, backupDue, backupFileName, backupsToDelete } from './backupPlan'

// Copia diaria de la configuración (perfiles, redes y ajustes, el mismo archivo que
// «Exportar»): sirve para recuperarla tras un fallo del disco o un borrado por error. No lleva
// las sesiones iniciadas, que viven en las carpetas de datos de cada red.
export function backupDir(): string {
  return join(app.getPath('userData'), 'backups')
}

async function runBackup(): Promise<void> {
  if (!getSettings().autoBackup) return
  const dir = backupDir()
  await mkdir(dir, { recursive: true })
  const names = await readdir(dir)
  const now = new Date()
  if (backupDue(names, now)) {
    // Una copia a medias (disco lleno) contaba como la del día y no se volvía a intentar.
    await writeAtomic(join(dir, backupFileName(now)), JSON.stringify(store.store, null, 2), 0o600)
    names.push(backupFileName(now))
  }
  for (const old of backupsToDelete(names, BACKUPS_KEPT)) await rm(join(dir, old), { force: true })
}

export function startBackups(): void {
  const run = (): void => void runBackup().catch((err) => console.warn('[Socialite] No se pudo guardar la copia:', (err as Error).message))
  // Sin prisa al arrancar: que no compita con la carga de las redes.
  setTimeout(run, 30_000)
  setInterval(run, 6 * 60 * 60 * 1000).unref()
}

export async function openBackupFolder(): Promise<void> {
  await mkdir(backupDir(), { recursive: true })
  await shell.openPath(backupDir())
}
