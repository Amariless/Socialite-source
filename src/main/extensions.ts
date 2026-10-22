import type { Session } from 'electron'
import { app } from 'electron'
import { promises as fs } from 'fs'
import path from 'path'
import os from 'os'
import AdmZip from 'adm-zip'
import { nanoid } from 'nanoid'
import store from './store'
import type { InstalledExtension, DetectedExtension } from '../shared/types'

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
  return name || 'Extensión sin nombre'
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
  return name || 'Extensión sin nombre'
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
  if (!destDir.startsWith(root + path.sep)) throw new Error('Identificador de extensión no válido')
  await fs.rm(destDir, { recursive: true, force: true })
  await fs.mkdir(destDir, { recursive: true })
  const zip = new AdmZip(xpiPath)
  zip.extractAllTo(destDir, true)
  return destDir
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
  const entry: InstalledExtension = {
    id: nanoid(10),
    name,
    version: manifest.version || '0.0.0',
    path: dirPath,
    enabled: true,
    iconPath: icon
  }
  const current = store.get('extensions').filter((e) => e.path !== dirPath)
  store.set('extensions', [...current, entry])
  return entry
}

// Importa un .xpi de Firefox seleccionado manualmente por el usuario.
export async function addExtensionFromXpi(xpiPath: string): Promise<InstalledExtension> {
  const zip = new AdmZip(xpiPath)
  const manifest = readZipManifest(zip)
  if (!manifest) throw new Error('El archivo .xpi no contiene un manifest.json válido')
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
  if (!detected) throw new Error('Esa extensión ya no está disponible en el equipo')
  let finalPath = detected.path
  if (detected.sourceBrowser === 'Firefox') {
    finalPath = await extractXpi(detected.path, detected.id)
  }
  const entry: InstalledExtension = {
    id: detected.id,
    name: detected.name,
    version: detected.version,
    path: finalPath,
    enabled: true,
    iconPath: detected.iconPath,
    sourceBrowser: detected.sourceBrowser
  }
  const current = store.get('extensions').filter((e) => e.id !== entry.id)
  store.set('extensions', [...current, entry])
  return entry
}

export function removeExtension(id: string): void {
  store.set(
    'extensions',
    store.get('extensions').filter((e) => e.id !== id)
  )
  // No tocamos `runtimeIds` aquí: quien la descarga de verdad de cada sesión de
  // Chromium (ses.removeExtension) es syncExtensionsForSession, que se llama justo
  // después de esto (ver resyncAllExtensions en main/index.ts). Si borráramos la
  // entrada de runtimeIds antes, esa función ya no vería el id "de más" y nunca
  // llamaría a removeExtension — la extensión se quedaba cargada hasta reiniciar la app.
}

export function toggleExtension(id: string, enabled: boolean): void {
  store.set(
    'extensions',
    store.get('extensions').map((e) => (e.id === id ? { ...e, enabled } : e))
  )
}

// --- Sincronización en vivo con cada sesión (partición) de webview ---------

const runtimeIds = new Map<string, Map<string, string>>() // partition -> ourExtId -> electronExtId

export async function syncExtensionsForSession(partition: string, ses: Session): Promise<void> {
  const enabled = store.get('extensions').filter((e) => e.enabled)
  const current = runtimeIds.get(partition) ?? new Map<string, string>()

  for (const [ourId, electronId] of [...current]) {
    if (!enabled.some((e) => e.id === ourId)) {
      try {
        ses.removeExtension(electronId)
      } catch {
        /* ya no cargada, ignorar */
      }
      current.delete(ourId)
    }
  }

  for (const ext of enabled) {
    if (current.has(ext.id)) continue
    try {
      const loaded = await ses.loadExtension(ext.path, { allowFileAccess: true })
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
