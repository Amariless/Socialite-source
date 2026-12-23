import type { Session } from 'electron'
import { app, net } from 'electron'
import { promises as fs } from 'fs'
import path from 'path'
import os from 'os'
import AdmZip from 'adm-zip'
import { nanoid } from 'nanoid'
import store from './store'
import { tr } from './i18n'
import type { InstalledExtension, DetectedExtension, ExtensionScope } from '../shared/types'

// ---------------------------------------------------------------------------
// Detección de extensiones ya instaladas en navegadores Chromium (Chrome, Edge,
// Brave, Vivaldi, Chromium) y en Firefox, para poder "importarlas" a Socialite
// con un clic en vez de tener que descargar/descomprimir nada a mano.
//
// Nota de compatibilidad: Socialite usa Electron, que solo implementa el motor
// de extensiones de Chromium. Las extensiones de Chrome/Edge/Brave funcionan de
// forma nativa. Las de Firefox (.xpi) comparten el estándar WebExtensions, así
// que muchas —sobre todo bloqueadores de anuncios sencillos— también funcionan,
// pero las que usan APIs específicas de Firefox pueden fallar. Es soporte
// "best effort", no una garantía.
// ---------------------------------------------------------------------------

function chromiumRoots(): { browser: string; base: string }[] {
  const home = os.homedir()
  if (process.platform === 'linux') {
    return [
      { browser: 'Google Chrome', base: path.join(home, '.config/google-chrome') },
      { browser: 'Google Chrome Beta', base: path.join(home, '.config/google-chrome-beta') },
      { browser: 'Chromium', base: path.join(home, '.config/chromium') },
      { browser: 'Microsoft Edge', base: path.join(home, '.config/microsoft-edge') },
      { browser: 'Brave', base: path.join(home, '.config/BraveSoftware/Brave-Browser') },
      { browser: 'Vivaldi', base: path.join(home, '.config/vivaldi') }
    ]
  }
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData/Local')
    return [
      { browser: 'Google Chrome', base: path.join(localAppData, 'Google/Chrome/User Data') },
      { browser: 'Google Chrome Beta', base: path.join(localAppData, 'Google/Chrome Beta/User Data') },
      { browser: 'Chromium', base: path.join(localAppData, 'Chromium/User Data') },
      { browser: 'Microsoft Edge', base: path.join(localAppData, 'Microsoft/Edge/User Data') },
      { browser: 'Brave', base: path.join(localAppData, 'BraveSoftware/Brave-Browser/User Data') },
      { browser: 'Vivaldi', base: path.join(localAppData, 'Vivaldi/User Data') }
    ]
  }
  return []
}

function firefoxRoots(): string[] {
  const home = os.homedir()
  if (process.platform === 'linux') {
    return [path.join(home, '.mozilla/firefox'), path.join(home, '.var/app/org.mozilla.firefox/.mozilla/firefox')]
  }
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(home, 'AppData/Roaming')
    return [path.join(appData, 'Mozilla/Firefox/Profiles')]
  }
  return []
}

async function dirExists(p: string): Promise<boolean> {
  try {
    const s = await fs.stat(p)
    return s.isDirectory()
  } catch {
    return false
  }
}

async function listProfileDirs(base: string): Promise<string[]> {
  if (!(await dirExists(base))) return []
  const entries = await fs.readdir(base, { withFileTypes: true }).catch(() => [])
  return entries
    .filter((e) => e.isDirectory() && (e.name === 'Default' || e.name.startsWith('Profile ')))
    .map((e) => path.join(base, e.name))
}

interface ManifestResult {
  dir: string
  manifest: Record<string, any>
}

async function readManifest(extDir: string): Promise<ManifestResult | null> {
  try {
    const versions = await fs.readdir(extDir, { withFileTypes: true })
    const versionDirs = versions
      .filter((v) => v.isDirectory())
      .map((v) => v.name)
      .sort()
      .reverse()
    for (const v of versionDirs) {
      const manifestPath = path.join(extDir, v, 'manifest.json')
      try {
        const raw = await fs.readFile(manifestPath, 'utf-8')
        return { dir: path.join(extDir, v), manifest: JSON.parse(raw) }
      } catch {
        continue
      }
    }
  } catch {
    return null
  }
  return null
}

async function resolveName(dir: string, manifest: Record<string, any>): Promise<string> {
  let name = manifest.name as string | undefined
  if (name && name.startsWith('__MSG_')) {
    const key = name.slice(6, -2)
    const locale = manifest.default_locale || 'en'
    try {
      const raw = await fs.readFile(path.join(dir, '_locales', locale, 'messages.json'), 'utf-8')
      const messages = JSON.parse(raw)
      name = messages[key]?.message || key
    } catch {
      name = key
    }
  }
  return name || tr('ext.unnamed')
}

async function resolveIcon(dir: string, manifest: Record<string, any>): Promise<string | undefined> {
  const icons = manifest.icons as Record<string, string> | undefined
  if (!icons) return undefined
  const sizes = Object.keys(icons)
    .map(Number)
    .filter((n) => !Number.isNaN(n))
    .sort((a, b) => b - a)
  for (const size of sizes) {
    try {
      const iconPath = path.join(dir, icons[String(size)])
      const buf = await fs.readFile(iconPath)
      const ext = path.extname(iconPath).slice(1) || 'png'
      return `data:image/${ext};base64,${buf.toString('base64')}`
    } catch {
      continue
    }
  }
  return undefined
}

// Un zip de extensión no puede escribir fuera de su carpeta ni ser desproporcionado:
// rutas con "..", absolutas o con letra de unidad, demasiadas entradas o demasiado grande.
const MAX_ZIP_ENTRIES = 20_000
const MAX_ZIP_BYTES = 300 * 1024 * 1024
export function assertSafeZip(zip: AdmZip): void {
  const entries = zip.getEntries()
  if (entries.length > MAX_ZIP_ENTRIES) throw new Error(tr('err.extBadId'))
  let total = 0
  for (const e of entries) {
    const name = e.entryName.replace(/\\/g, '/')
    if (name.startsWith('/') || /^[a-zA-Z]:/.test(name) || name.split('/').includes('..')) throw new Error(tr('err.extBadId'))
    total += e.header.size
  }
  if (total > MAX_ZIP_BYTES) throw new Error(tr('err.extBadId'))
}

// --- Firefox (.xpi = zip) --------------------------------------------------

function readZipManifest(zip: AdmZip): Record<string, any> | null {
  const entry = zip.getEntry('manifest.json')
  if (!entry) return null
  try {
    return JSON.parse(zip.readAsText(entry, 'utf-8'))
  } catch {
    return null
  }
}

function resolveZipName(zip: AdmZip, manifest: Record<string, any>): string {
  let name = manifest.name as string | undefined
  if (name && name.startsWith('__MSG_')) {
    const key = name.slice(6, -2)
    const locale = manifest.default_locale || 'en'
    const entry = zip.getEntry(`_locales/${locale}/messages.json`)
    if (entry) {
      try {
        const messages = JSON.parse(zip.readAsText(entry, 'utf-8'))
        name = messages[key]?.message || key
      } catch {
        name = key
      }
    } else {
      name = key
    }
  }
  return name || tr('ext.unnamed')
}

function resolveZipIcon(zip: AdmZip, manifest: Record<string, any>): string | undefined {
  const icons = manifest.icons as Record<string, string> | undefined
  if (!icons) return undefined
  const sizes = Object.keys(icons)
    .map(Number)
    .filter((n) => !Number.isNaN(n))
    .sort((a, b) => b - a)
  for (const size of sizes) {
    const iconPath = icons[String(size)].replace(/^\.?\//, '')
    const entry = zip.getEntry(iconPath)
    if (!entry) continue
    const buf = zip.readFile(entry)
    if (!buf) continue
    const ext = path.extname(iconPath).slice(1) || 'png'
    return `data:image/${ext};base64,${buf.toString('base64')}`
  }
  return undefined
}

async function scanFirefoxExtensions(installedPaths: Set<string>): Promise<DetectedExtension[]> {
  const found: DetectedExtension[] = []
  for (const root of firefoxRoots()) {
    if (!(await dirExists(root))) continue
    const profiles = await fs.readdir(root, { withFileTypes: true }).catch(() => [])
    for (const profile of profiles) {
      if (!profile.isDirectory()) continue
      const extDir = path.join(root, profile.name, 'extensions')
      if (!(await dirExists(extDir))) continue
      const files = await fs.readdir(extDir).catch(() => [])
      for (const file of files) {
        if (!file.endsWith('.xpi')) continue
        const xpiPath = path.join(extDir, file)
        try {
          const zip = new AdmZip(xpiPath)
          const manifest = readZipManifest(zip)
          if (!manifest) continue
          const id =
            manifest.browser_specific_settings?.gecko?.id ||
            manifest.applications?.gecko?.id ||
            path.basename(file, '.xpi')
          const name = resolveZipName(zip, manifest)
          const icon = resolveZipIcon(zip, manifest)
          found.push({
            id,
            name,
            version: manifest.version || '0.0.0',
            path: xpiPath,
            iconPath: icon,
            sourceBrowser: 'Firefox',
            alreadyAdded: installedPaths.has(id)
          })
        } catch {
          continue
        }
      }
    }
  }
  return found
}

function importedExtensionsDir(): string {
  return path.join(app.getPath('userData'), 'imported-extensions')
}

// Extrae un .xpi (zip) a una carpeta persistente para que Electron pueda cargarlo
// como extensión "unpacked" (loadExtension exige una carpeta real, no un zip).
// El id sale del manifest de un archivo ajeno (o del renderer): nunca debe poder
// escapar de la carpeta de extensiones importadas ni contener separadores de ruta.
function safeExtId(id: string): string {
  return /^[\w.@{}-]{1,100}$/.test(id) && !id.includes('..') ? id : nanoid(10)
}

async function extractXpi(xpiPath: string, rawExtId: string): Promise<string> {
  const extId = safeExtId(rawExtId)
  const root = path.resolve(importedExtensionsDir())
  const destDir = path.resolve(root, extId)
  if (!destDir.startsWith(root + path.sep)) throw new Error(tr('err.extBadId'))
  await fs.rm(destDir, { recursive: true, force: true })
  await fs.mkdir(destDir, { recursive: true })
  const zip = new AdmZip(xpiPath)
  assertSafeZip(zip)
  zip.extractAllTo(destDir, true)
  return destDir
}

// Socialite nunca carga una extensión desde la carpeta de otro navegador: Electron
// escribe en la carpeta que carga y, además, si ese navegador la actualiza o la borra,
// se rompe aquí (o allí). Todo lo que se importa se COPIA a la carpeta propia.
async function copyIntoOwnDir(srcDir: string, rawExtId: string): Promise<string> {
  const root = path.resolve(importedExtensionsDir())
  const destDir = path.resolve(root, safeExtId(rawExtId))
  if (!destDir.startsWith(root + path.sep)) throw new Error(tr('err.extBadId'))
  if (path.resolve(srcDir) === destDir) return destDir
  await fs.rm(destDir, { recursive: true, force: true })
  await fs.mkdir(root, { recursive: true })
  // `_metadata` lo genera el navegador de origen (firmas de verificación): sobra y, con
  // una firma que ya no cuadra, Chromium consideraría la extensión "dañada".
  await fs.cp(srcDir, destDir, { recursive: true, filter: (src) => path.basename(src) !== '_metadata' })
  return destDir
}

function isOwnPath(p: string): boolean {
  const root = path.resolve(importedExtensionsDir()) + path.sep
  return path.resolve(p).startsWith(root)
}

let migration: Promise<void> | null = null
// Las que se importaron antes de copiar seguían apuntando a la carpeta del otro
// navegador: se copian ahora, una vez, y se deja de tocar aquello.
function migrateForeignExtensions(): Promise<void> {
  migration ??= (async () => {
    const list = store.get('extensions')
    let changed = false
    const next: InstalledExtension[] = []
    for (const ext of list) {
      if (isOwnPath(ext.path)) {
        next.push(ext)
        continue
      }
      try {
        next.push({ ...ext, path: await copyIntoOwnDir(ext.path, ext.id) })
        changed = true
      } catch (err) {
        console.warn(`[Socialite] No se pudo copiar la extensión "${ext.name}":`, (err as Error).message)
        next.push(ext)
      }
    }
    if (changed) store.set('extensions', next)
  })()
  return migration
}

// --- Chrome Web Store ----------------------------------------------------------

const MAX_CRX_BYTES = 150 * 1024 * 1024

// Acepta el id suelto o un enlace de la tienda (chromewebstore.google.com/detail/…/ID,
// chrome.google.com/webstore/detail/…/ID).
export function parseStoreId(input: string): string | null {
  const text = input.trim()
  if (/^[a-p]{32}$/.test(text)) return text
  try {
    const url = new URL(text)
    if (!['chromewebstore.google.com', 'chrome.google.com'].includes(url.hostname)) return null
    const m = url.pathname.split('/').find((part) => /^[a-p]{32}$/.test(part))
    return m ?? null
  } catch {
    return null
  }
}

// Un .crx es un zip con una cabecera delante (CRX2 o CRX3).
function crxToZip(buf: Buffer): Buffer {
  if (buf.length < 16 || buf.toString('latin1', 0, 4) !== 'Cr24') throw new Error(tr('err.extStoreDownload'))
  const version = buf.readUInt32LE(4)
  if (version === 3) return buf.subarray(12 + buf.readUInt32LE(8))
  if (version === 2) return buf.subarray(16 + buf.readUInt32LE(8) + buf.readUInt32LE(12))
  throw new Error(tr('err.extStoreDownload'))
}

export async function addExtensionFromStore(input: string): Promise<InstalledExtension> {
  const id = parseStoreId(input)
  if (!id) throw new Error(tr('err.extStoreId'))
  const url =
    'https://clients2.google.com/service/update2/crx?response=redirect&acceptformat=crx2,crx3' +
    `&prodversion=${encodeURIComponent(process.versions.chrome)}` +
    `&x=${encodeURIComponent(`id=${id}&installsource=ondemand&uc`)}`
  const res = await net.fetch(url).catch(() => null)
  if (!res) throw new Error(tr('err.extStoreDownload'))
  if (res.status === 204 || res.status === 404) throw new Error(tr('err.extStoreNone'))
  if (!res.ok || Number(res.headers.get('content-length') ?? 0) > MAX_CRX_BYTES) throw new Error(tr('err.extStoreDownload'))
  const buf = Buffer.from(await res.arrayBuffer().catch(() => new ArrayBuffer(0)))
  if (buf.length === 0) throw new Error(tr('err.extStoreNone'))
  if (buf.length > MAX_CRX_BYTES) throw new Error(tr('err.extStoreDownload'))
  const zip = new AdmZip(crxToZip(buf))
  assertSafeZip(zip)
  const manifest = readZipManifest(zip)
  if (!manifest) throw new Error(tr('err.xpiNoManifest'))
  const root = path.resolve(importedExtensionsDir())
  const dest = path.resolve(root, id)
  await fs.rm(dest, { recursive: true, force: true })
  await fs.mkdir(dest, { recursive: true })
  zip.extractAllTo(dest, true)
  const entry: InstalledExtension = {
    id,
    name: resolveZipName(zip, manifest),
    version: manifest.version || '0.0.0',
    path: dest,
    enabled: true,
    iconPath: resolveZipIcon(zip, manifest),
    sourceBrowser: 'Chrome Web Store'
  }
  const keep = store.get('extensions').find((e) => e.id === id)
  const current = store.get('extensions').filter((e) => e.id !== id)
  store.set('extensions', [...current, keep?.scope ? { ...entry, scope: keep.scope } : entry])
  return entry
}

// --- API pública -------------------------------------------------------------

export async function scanInstalledExtensions(): Promise<DetectedExtension[]> {
  const installed = store.get('extensions')
  const installedIds = new Set(installed.map((e) => e.id))
  const found: DetectedExtension[] = []

  for (const { browser, base } of chromiumRoots()) {
    const profiles = await listProfileDirs(base)
    for (const profileDir of profiles) {
      const extRoot = path.join(profileDir, 'Extensions')
      if (!(await dirExists(extRoot))) continue
      let extIds: string[] = []
      try {
        extIds = (await fs.readdir(extRoot, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name)
      } catch {
        continue
      }
      for (const id of extIds) {
        const result = await readManifest(path.join(extRoot, id))
        if (!result) continue
        const { dir, manifest } = result
        if (manifest.theme) continue
        const name = await resolveName(dir, manifest)
        const icon = await resolveIcon(dir, manifest)
        found.push({
          id,
          name,
          version: manifest.version || '0.0.0',
          path: dir,
          iconPath: icon,
          sourceBrowser: browser,
          alreadyAdded: installedIds.has(id)
        })
      }
    }
  }

  found.push(...(await scanFirefoxExtensions(installedIds)))

  const seen = new Set<string>()
  return found.filter((f) => (seen.has(f.id) ? false : (seen.add(f.id), true)))
}

export async function addExtensionFromPath(dirPath: string): Promise<InstalledExtension> {
  const manifestPath = path.join(dirPath, 'manifest.json')
  const raw = await fs.readFile(manifestPath, 'utf-8')
  const manifest = JSON.parse(raw)
  const name = await resolveName(dirPath, manifest)
  const icon = await resolveIcon(dirPath, manifest)
  const id = nanoid(10)
  const entry: InstalledExtension = {
    id,
    name,
    version: manifest.version || '0.0.0',
    path: await copyIntoOwnDir(dirPath, id),
    enabled: true,
    iconPath: icon
  }
  store.set('extensions', [...store.get('extensions'), entry])
  return entry
}

// Importa un .xpi de Firefox seleccionado manualmente por el usuario.
export async function addExtensionFromXpi(xpiPath: string): Promise<InstalledExtension> {
  const zip = new AdmZip(xpiPath)
  const manifest = readZipManifest(zip)
  if (!manifest) throw new Error(tr('err.xpiNoManifest'))
  const id =
    manifest.browser_specific_settings?.gecko?.id ||
    manifest.applications?.gecko?.id ||
    nanoid(10)
  const name = resolveZipName(zip, manifest)
  const icon = resolveZipIcon(zip, manifest)
  const dir = await extractXpi(xpiPath, id)
  const entry: InstalledExtension = {
    id,
    name,
    version: manifest.version || '0.0.0',
    path: dir,
    enabled: true,
    iconPath: icon,
    sourceBrowser: 'Firefox'
  }
  const current = store.get('extensions').filter((e) => e.id !== id)
  store.set('extensions', [...current, entry])
  return entry
}

export async function addDetectedExtension(requested: DetectedExtension): Promise<InstalledExtension> {
  // No nos fiamos del objeto que manda la interfaz: se vuelve a escanear y se usa el
  // que de verdad existe en este equipo (mismo id y ruta).
  const detected = (await scanInstalledExtensions()).find((d) => d.id === requested.id && d.path === requested.path)
  if (!detected) throw new Error(tr('err.extGone'))
  const finalPath = detected.sourceBrowser === 'Firefox' ? await extractXpi(detected.path, detected.id) : await copyIntoOwnDir(detected.path, detected.id)
  const entry: InstalledExtension = {
    id: detected.id,
    name: detected.name,
    version: detected.version,
    path: finalPath,
    enabled: true,
    iconPath: detected.iconPath,
    sourceBrowser: detected.sourceBrowser
  }
  const keep = store.get('extensions').find((e) => e.id === entry.id)
  const current = store.get('extensions').filter((e) => e.id !== entry.id)
  store.set('extensions', [...current, keep?.scope ? { ...entry, scope: keep.scope } : entry])
  return entry
}

export function removeExtension(id: string): void {
  const gone = store.get('extensions').find((e) => e.id === id)
  store.set(
    'extensions',
    store.get('extensions').filter((e) => e.id !== id)
  )
  // Solo se borra la copia propia; nunca una carpeta ajena.
  if (gone && isOwnPath(gone.path)) void fs.rm(gone.path, { recursive: true, force: true }).catch(() => {})
  // No tocamos `runtimeIds` aquí: quien la descarga de verdad de cada sesión de
  // Chromium (ses.removeExtension) es syncExtensionsForSession, que se llama justo
  // después de esto (ver resyncAllExtensions en main/index.ts). Si borráramos la
  // entrada de runtimeIds antes, esa función ya no vería el id "de más" y nunca
  // llamaría a removeExtension — la extensión se quedaba cargada hasta reiniciar la app.
}

export function setExtensionScope(id: string, scope: ExtensionScope): void {
  const mode = scope?.mode
  if (mode !== 'all' && mode !== 'only' && mode !== 'except') return
  const services = Array.isArray(scope.services) ? [...new Set(scope.services.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 100))].slice(0, 300) : []
  store.set(
    'extensions',
    store.get('extensions').map((e) => (e.id === id ? { ...e, scope: { mode, services } } : e))
  )
}

// ¿Esta extensión debe estar en la sesión de esta red? `key` es el id de catálogo de la
// red (o BROWSER_TAB_INSTANCE_ID en las pestañas del navegador).
export function appliesTo(ext: InstalledExtension, key: string | undefined): boolean {
  const scope = ext.scope
  if (!scope || scope.mode === 'all') return true
  if (!key) return false
  return scope.mode === 'only' ? scope.services.includes(key) : !scope.services.includes(key)
}

export function toggleExtension(id: string, enabled: boolean): void {
  store.set(
    'extensions',
    store.get('extensions').map((e) => (e.id === id ? { ...e, enabled } : e))
  )
}

// --- Sincronización en vivo con cada sesión (partición) de webview ---------

const runtimeIds = new Map<string, Map<string, string>>() // partition -> ourExtId -> electronExtId

export async function syncExtensionsForSession(partition: string, ses: Session, scopeKey?: string): Promise<void> {
  await migrateForeignExtensions()
  const enabled = store.get('extensions').filter((e) => e.enabled && appliesTo(e, scopeKey))
  const current = runtimeIds.get(partition) ?? new Map<string, string>()

  for (const [ourId, electronId] of [...current]) {
    if (!enabled.some((e) => e.id === ourId)) {
      try {
        ses.extensions.removeExtension(electronId)
      } catch {
        /* ya no cargada, ignorar */
      }
      current.delete(ourId)
    }
  }

  for (const ext of enabled) {
    if (current.has(ext.id)) continue
    try {
      const loaded = await ses.extensions.loadExtension(ext.path, { allowFileAccess: true })
      current.set(ext.id, loaded.id)
    } catch (err) {
      console.warn(`[Socialite] No se pudo cargar la extensión "${ext.name}":`, (err as Error).message)
    }
  }

  runtimeIds.set(partition, current)
}

export function forgetSession(partition: string): void {
  runtimeIds.delete(partition)
}
