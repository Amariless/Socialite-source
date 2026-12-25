import { readdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { join } from 'path'

// Un socialite-config.json dañado (apagón, disco que falla, edición a mano) hacía que la app no
// abriera. Antes de leerlo se comprueba: si no sirve, se aparta (no se borra) y se recupera la
// copia automática más reciente que sí sirva.

export interface ConfigRecovery {
  // Dónde quedó el archivo dañado.
  kept: string
  // Copia con la que se sustituyó (nombre del archivo), o null si no había ninguna.
  restored: string | null
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

export function isUsableConfig(text: string): boolean {
  try {
    const data: unknown = JSON.parse(text)
    if (!isObject(data)) return false
    if (data.settings !== undefined && !isObject(data.settings)) return false
    if (data.profiles !== undefined && !(Array.isArray(data.profiles) && data.profiles.every((p) => isObject(p) && Array.isArray(p.services)))) return false
    return true
  } catch {
    return false
  }
}

export function recoverDamagedConfig(dir: string, name: string, now = new Date()): ConfigRecovery | null {
  const file = join(dir, `${name}.json`)
  let text: string
  try {
    text = readFileSync(file, 'utf-8')
  } catch {
    return null // no existe (primera vez) o no se puede leer: no se toca
  }
  if (isUsableConfig(text)) return null

  const kept = join(dir, `${name}.damaged-${now.toISOString().replace(/[:.]/g, '-')}.json`)
  renameSync(file, kept)

  const backups = join(dir, 'backups')
  let names: string[] = []
  try {
    names = readdirSync(backups).filter((n) => /^socialite-backup-\d{4}-\d{2}-\d{2}\.json$/.test(n))
  } catch {
    /* sin copias */
  }
  for (const backup of names.sort().reverse()) {
    try {
      const copy = readFileSync(join(backups, backup), 'utf-8')
      if (!isUsableConfig(copy) || !(JSON.parse(copy) as { profiles?: unknown[] }).profiles?.length) continue
      writeFileSync(`${file}.tmp`, copy, { encoding: 'utf-8', mode: 0o600 })
      renameSync(`${file}.tmp`, file)
      return { kept, restored: backup }
    } catch {
      continue
    }
  }
  return { kept, restored: null }
}
