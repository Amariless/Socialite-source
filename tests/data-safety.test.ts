import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let userData = ''
vi.mock('electron', () => ({ app: { getPath: () => userData, getAppPath: () => userData }, session: {}, shell: {} }))
vi.mock('../src/main/log', () => ({ logError: () => undefined }))
vi.mock('../src/main/settings', () => ({ getSettings: () => ({ askDownloadLocation: false, downloadFolder: userData }) }))
// Para simular un disco lleno (escribe la mitad y falla) o una escritura que no termina.
let writeMode: 'ok' | 'full' | 'stuck' = 'ok'
vi.mock('fs/promises', async (original) => {
  const real = await original<typeof import('fs/promises')>()
  return {
    ...real,
    writeFile: async (file: string, data: string, options?: unknown) => {
      if (writeMode === 'stuck') return new Promise<void>(() => undefined)
      if (writeMode === 'full') {
        await real.writeFile(file, data.slice(0, 5))
        throw Object.assign(new Error('no space left'), { code: 'ENOSPC' })
      }
      return real.writeFile(file, data, options as never)
    }
  }
})

beforeEach(() => {
  userData = mkdtempSync(join(tmpdir(), 'socialite-test-'))
  writeMode = 'ok'
  vi.resetModules()
})
afterEach(() => vi.useRealTimers())

const config = JSON.stringify({ profiles: [{ id: 'p1', name: 'Mío', services: [] }], settings: {} })

describe('configuración dañada', () => {
  const file = (): string => join(userData, 'socialite-config.json')
  const backup = (date: string, text: string): void => {
    mkdirSync(join(userData, 'backups'), { recursive: true })
    writeFileSync(join(userData, 'backups', `socialite-backup-${date}.json`), text)
  }

  it('se aparta y se recupera la copia más reciente que sirva', async () => {
    const { recoverDamagedConfig } = await import('../src/main/configRecovery')
    writeFileSync(file(), '{"profiles":[{"id":"p1","na')
    backup('2026-12-23', config)
    backup('2026-12-24', '{"profiles":') // copia a medias: se salta
    const result = recoverDamagedConfig(userData, 'socialite-config')
    expect(result?.restored).toBe('socialite-backup-2026-12-23.json')
    expect(readFileSync(file(), 'utf-8')).toBe(config)
    expect(readFileSync(result!.kept, 'utf-8')).toBe('{"profiles":[{"id":"p1","na')
  })

  it('sin copias, se aparta y la app puede arrancar de cero', async () => {
    const { recoverDamagedConfig } = await import('../src/main/configRecovery')
    writeFileSync(file(), '')
    expect(recoverDamagedConfig(userData, 'socialite-config')?.restored).toBeNull()
    expect(existsSync(file())).toBe(false)
  })

  it('no toca una buena ni la primera vez', async () => {
    const { recoverDamagedConfig } = await import('../src/main/configRecovery')
    expect(recoverDamagedConfig(userData, 'socialite-config')).toBeNull()
    writeFileSync(file(), config)
    expect(recoverDamagedConfig(userData, 'socialite-config')).toBeNull()
  })
})

describe('sesiones al arrancar', () => {
  const partition = (name: string): string => {
    const dir = join(userData, 'Partitions', name)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'Cookies'), 'sesion')
    return dir
  }

  it('una configuración nueva (perdida o sustituida) no borra ninguna sesión', async () => {
    const { startupCleanup } = await import('../src/main/storage')
    const old = partition('viejo__red1')
    await startupCleanup(500, [{ id: 'nuevo', services: [] }], '__browser__', () => true)
    expect(existsSync(join(old, 'Cookies'))).toBe(true)
  })

  it('sí borra la de una red que se quitó', async () => {
    const { startupCleanup } = await import('../src/main/storage')
    const removed = partition('perfil__red-1')
    const kept = partition('perfil__red2')
    await startupCleanup(500, [{ id: 'perfil', services: [{ instanceId: 'red2' }] }], '__browser__', () => true, ['Perfil__Red-1', 'perfil__red2'])
    expect(existsSync(removed)).toBe(false)
    expect(existsSync(kept)).toBe(true)
  })
})

describe('marcadores e historial', () => {
  const file = (): string => join(userData, 'browser-data.json')

  it('un archivo dañado se conserva en vez de pisarlo con uno vacío', async () => {
    writeFileSync(file(), '{"bookmarks":[{"title":"valioso"')
    const data = await import('../src/main/browserData')
    data.recordVisit('p1', 'https://ejemplo.org/', 'x')
    data.flushBrowserData()
    const damaged = readdirSync(userData).find((n) => n.startsWith('browser-data.damaged-'))
    expect(readFileSync(join(userData, damaged!), 'utf-8')).toContain('valioso')
  })

  it('al salir se escribe también lo que estaba a medio guardar', async () => {
    vi.useFakeTimers()
    const data = await import('../src/main/browserData')
    writeMode = 'stuck'
    data.recordVisit('p1', 'https://ejemplo.org/', 'x')
    await vi.advanceTimersByTimeAsync(2000)
    data.flushBrowserData()
    expect(readFileSync(file(), 'utf-8')).toContain('ejemplo.org')
  })
})

describe('copia de seguridad con el disco lleno', () => {
  it('no deja un archivo a medias con el nombre bueno', async () => {
    const { writeAtomic } = await import('../src/main/atomicWrite')
    writeMode = 'full'
    await expect(writeAtomic(join(userData, 'copia.json'), config)).rejects.toThrow()
    expect(readdirSync(userData)).toEqual([])
  })
})

describe('descargas a la vez con el mismo nombre', () => {
  it('no se pisan', async () => {
    const { trackDownload } = await import('../src/main/downloads')
    const paths: string[] = []
    const item = (): Electron.DownloadItem =>
      ({ getFilename: () => 'informe.pdf', getURL: () => 'https://ejemplo.org/f', getTotalBytes: () => 1, setSavePath: (p: string) => paths.push(p), on: () => undefined, once: () => undefined }) as unknown as Electron.DownloadItem
    trackDownload(item(), () => undefined)
    trackDownload(item(), () => undefined)
    expect(paths).toEqual([join(userData, 'informe.pdf'), join(userData, 'informe (1).pdf')])
  })
})
