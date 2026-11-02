import { app, session } from 'electron'
import type { Session } from 'electron'
import { readdir, rm, stat } from 'fs/promises'
import { join } from 'path'
import type { StorageUsage } from '../shared/types'

// Lo que Chromium guarda por cada sesión (cada red de cada perfil es una "partición"). Todo
// esto se regenera solo; lo que mantiene el inicio de sesión (Cookies, Local Storage,
// IndexedDB…) no está en estas listas y nunca se toca.
const CACHE_DIRS = ['Cache', 'GPUCache', 'DawnCache', 'DawnGraphiteCache', 'DawnWebGPUCache', 'Shared Dictionary']
const CODE_DIRS = ['Code Cache']
const OFFLINE_DIRS = ['Service Worker']
const REGENERABLE_DIRS = [...CACHE_DIRS, ...CODE_DIRS, ...OFFLINE_DIRS]

const partitionsRoot = (): string => join(app.getPath('userData'), 'Partitions')

async function dirSize(path: string): Promise<number> {
  let entries
  try {
    entries = await readdir(path, { withFileTypes: true })
  } catch {
    return 0
  }
  const sizes = await Promise.all(
    entries.map(async (entry) => {
      const full = join(path, entry.name)
      if (entry.isDirectory()) return dirSize(full)
      if (entry.isFile()) {
        try {
          return (await stat(full)).size
        } catch {
          return 0
        }
      }
      return 0
    })
  )
  return sizes.reduce((a, b) => a + b, 0)
}

async function listDirs(path: string): Promise<string[]> {
  try {
    return (await readdir(path, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name)
  } catch {
    return []
  }
}

// Reparte lo que ocupa una carpeta de datos de Chromium (una partición, o la raíz de la
// app) entre caché, código compilado, datos sin conexión y el resto (las sesiones).
async function measureDataDir(dir: string, into: StorageUsage): Promise<void> {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return
  }
  await Promise.all(
    entries.map(async (entry) => {
      const full = join(dir, entry.name)
      const size = entry.isDirectory() ? await dirSize(full) : await stat(full).then((s) => s.size, () => 0)
      if (CACHE_DIRS.includes(entry.name)) into.cache += size
      else if (CODE_DIRS.includes(entry.name)) into.codeCache += size
      else if (OFFLINE_DIRS.includes(entry.name)) into.offline += size
      else into.sessions += size
    })
  )
}

export async function getStorageUsage(): Promise<StorageUsage> {
  const usage: StorageUsage = { cache: 0, codeCache: 0, offline: 0, sessions: 0, total: 0 }
  const root = partitionsRoot()
  const partitions = await listDirs(root)
  for (const name of partitions) await measureDataDir(join(root, name), usage)
  // Las cachés de la sesión por defecto (la propia interfaz) viven en la raíz de la app.
  const userData = app.getPath('userData')
  await Promise.all(
    REGENERABLE_DIRS.map(async (name) => {
      const size = await dirSize(join(userData, name))
      if (CACHE_DIRS.includes(name)) usage.cache += size
      else if (CODE_DIRS.includes(name)) usage.codeCache += size
      else usage.offline += size
    })
  )
  usage.total = usage.cache + usage.codeCache + usage.offline + usage.sessions
  return usage
}

async function clearSessionCaches(ses: Session): Promise<void> {
  await ses.clearCache().catch(() => undefined)
  await ses.clearCodeCaches({}).catch(() => undefined)
  await ses.clearStorageData({ storages: ['serviceworkers', 'cachestorage'] }).catch(() => undefined)
}

// Vacía las cachés. Sin `target`, las de todas las redes: las sesiones abiertas por la API
// de Chromium, y las de las que no están cargadas borrando sus carpetas (nadie las usa).
export async function clearCaches(openSessions: Iterable<Session>, target?: { partition: string }): Promise<void> {
  if (target) {
    await clearSessionCaches(session.fromPartition(target.partition))
    return
  }
  const live = new Set<string>()
  for (const ses of openSessions) {
    await clearSessionCaches(ses)
    if (ses.storagePath) live.add(ses.storagePath.toLowerCase())
  }
  await clearSessionCaches(session.defaultSession)

  const root = partitionsRoot()
  for (const name of await listDirs(root)) {
    const dir = join(root, name)
    if (live.has(dir.toLowerCase())) continue
    await Promise.all(REGENERABLE_DIRS.map((d) => rm(join(dir, d), { recursive: true, force: true }).catch(() => undefined)))
  }
}

// Nombre de carpeta que Chromium da a una partición: en minúsculas, y solo con letras,
// números y guion bajo. Se guardan las dos variantes por si un guion ('-' de un id) se
// guarda como '_' en disco.
function expectedDirNames(profiles: { id: string; services: { instanceId: string }[] }[], browserInstanceId: string): Set<string> {
  const names = new Set<string>()
  for (const p of profiles) {
    for (const instanceId of [...p.services.map((s) => s.instanceId), browserInstanceId]) {
      const raw = `${p.id}__${instanceId}`.toLowerCase()
      names.add(raw)
      names.add(raw.replace(/-/g, '_'))
    }
  }
  return names
}

export interface StartupCleanupResult {
  trimmed: number
  orphans: number
}

// Al arrancar, antes de abrir ninguna sesión (ninguna carpeta está en uso):
//  - la caché de cada red que pase del límite se borra entera (las sesiones no se tocan);
//  - las particiones que ya no pertenecen a ningún perfil (restos de redes o perfiles
//    borrados) se eliminan. Solo se borra una carpeta de nombre inequívoco que no
//    corresponda a ninguna red actual, y nunca si no hay perfiles que lo respalden.
export async function startupCleanup(
  limitMB: number,
  profiles: { id: string; services: { instanceId: string }[] }[],
  browserInstanceId: string,
  shouldContinue: () => boolean
): Promise<StartupCleanupResult> {
  const result: StartupCleanupResult = { trimmed: 0, orphans: 0 }
  const root = partitionsRoot()
  const expected = expectedDirNames(profiles, browserInstanceId)
  const limit = limitMB * 1024 * 1024

  for (const name of await listDirs(root)) {
    if (!shouldContinue()) break
    const dir = join(root, name)
    if (profiles.length > 0 && /^[a-z0-9_-]+$/.test(name) && !expected.has(name)) {
      await rm(dir, { recursive: true, force: true }).catch(() => undefined)
      result.orphans++
      continue
    }
    if (limit <= 0) continue
    let regenerable = 0
    for (const d of REGENERABLE_DIRS) regenerable += await dirSize(join(dir, d))
    if (regenerable > limit && shouldContinue()) {
      await Promise.all(REGENERABLE_DIRS.map((d) => rm(join(dir, d), { recursive: true, force: true }).catch(() => undefined)))
      result.trimmed++
    }
  }
  return result
}
