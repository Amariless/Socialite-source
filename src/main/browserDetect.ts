import { existsSync } from 'fs'
import { execFileSync } from 'child_process'
import { join } from 'path'
import type { DetectedBrowser } from '../shared/types'

// Candidatos conocidos: todos son navegadores Chromium reales y establecidos — es
// justo lo que hace que Google acepte el login ahí sin necesidad de ningún truco.
// Solo detectamos instalaciones nativas (no flatpak/snap) por simplicidad; cubre la
// gran mayoría de instalaciones en Linux y Windows.
const LINUX_BINS: { id: string; name: string; bins: string[] }[] = [
  { id: 'brave', name: 'Brave', bins: ['brave-browser', 'brave'] },
  { id: 'chrome', name: 'Google Chrome', bins: ['google-chrome-stable', 'google-chrome'] },
  { id: 'edge', name: 'Microsoft Edge', bins: ['microsoft-edge-stable', 'microsoft-edge'] },
  { id: 'vivaldi', name: 'Vivaldi', bins: ['vivaldi-stable', 'vivaldi'] },
  { id: 'opera', name: 'Opera', bins: ['opera'] },
  // Chromium a secas va al final: si hay algo de la lista de arriba instalado, se
  // prefiere (Chromium puro no siempre trae los codecs/extras de las builds oficiales).
  { id: 'chromium', name: 'Chromium', bins: ['chromium', 'chromium-browser'] }
]

function which(bin: string): string | null {
  try {
    const out = execFileSync('which', [bin], { encoding: 'utf-8' }).trim()
    return out || null
  } catch {
    return null
  }
}

function detectLinux(): DetectedBrowser[] {
  const found: DetectedBrowser[] = []
  for (const candidate of LINUX_BINS) {
    for (const bin of candidate.bins) {
      const path = which(bin)
      if (path) {
        found.push({ id: candidate.id, name: candidate.name, path })
        break
      }
    }
  }
  return found
}

function detectWindows(): DetectedBrowser[] {
  const pf = process.env['ProgramFiles'] || 'C:\\Program Files'
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)'
  const local = process.env['LOCALAPPDATA'] || ''
  const candidates: DetectedBrowser[] = [
    { id: 'brave', name: 'Brave', path: join(pf, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe') },
    { id: 'brave', name: 'Brave', path: join(pf86, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe') },
    { id: 'brave', name: 'Brave', path: join(local, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe') },
    { id: 'chrome', name: 'Google Chrome', path: join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe') },
    { id: 'chrome', name: 'Google Chrome', path: join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe') },
    { id: 'edge', name: 'Microsoft Edge', path: join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe') },
    { id: 'edge', name: 'Microsoft Edge', path: join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe') },
    { id: 'vivaldi', name: 'Vivaldi', path: join(local, 'Vivaldi', 'Application', 'vivaldi.exe') }
  ]
  const found: DetectedBrowser[] = []
  const seenIds = new Set<string>()
  for (const c of candidates) {
    if (seenIds.has(c.id)) continue
    if (existsSync(c.path)) {
      found.push(c)
      seenIds.add(c.id)
    }
  }
  return found
}

// Lista de navegadores Chromium reales instalados en el sistema, para elegir cuál usar
// en las ventanas "modo app" dedicadas al login (ver main/index.ts). Nunca incluye a
// Socialite/Electron — el punto es justamente usar un navegador de verdad.
export function detectInstalledBrowsers(): DetectedBrowser[] {
  return process.platform === 'win32' ? detectWindows() : detectLinux()
}
