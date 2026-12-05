import { execFileSync, spawn } from 'child_process'
import { readFileSync } from 'fs'
import { join } from 'path'

// Cómo está instalada esta copia: de eso depende con qué se actualiza. 'native' es el
// instalador propio de la plataforma (Windows).
export type InstallKind = 'native' | 'appimage' | 'pacman' | 'deb' | 'unknown'

function pacmanOwns(path: string): boolean {
  try {
    execFileSync('pacman', ['-Qqo', path], { stdio: 'ignore', timeout: 5000 })
    return true
  } catch {
    return false // no hay pacman, o el archivo no es de ningún paquete
  }
}

// electron-updater se guía por resources/package-type, que electron-builder no mete en los
// paquetes de pacman: sin él se creía un AppImage y se desactivaba sin decir nada. Aquí se
// le pregunta directamente a pacman si el ejecutable es suyo.
export function detectInstallKind(
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
  execPath: string,
  resourcesPath: string,
  ownedByPacman: (path: string) => boolean = pacmanOwns
): InstallKind {
  if (platform !== 'linux') return 'native'
  // Antes que APPIMAGE: esa variable la hereda cualquier programa abierto desde otro AppImage.
  if (ownedByPacman(execPath)) return 'pacman'
  if (env.APPIMAGE) return 'appimage'
  try {
    if (readFileSync(join(resourcesPath, 'package-type'), 'utf-8').trim() === 'deb') return 'deb'
  } catch {
    /* sin marca: copia suelta */
  }
  return 'unknown'
}

// Código con el que pkexec avisa de que se cerró la ventana de la contraseña.
export const PASSWORD_DISMISSED = 126

export interface InstallResult {
  code: number
  // Última línea de error, para enseñarla.
  detail: string
}

// Instala el paquete ya descargado (electron-updater comprobó su suma). Desde la terminal
// se usa sudo, que pide la contraseña ahí mismo; desde la app, la ventana de polkit. No se
// sincronizan las bases de pacman: en Arch eso deja el sistema a medio actualizar.
export function installWithPacman(file: string, terminal: boolean): Promise<InstallResult> {
  const tool = terminal ? 'sudo' : 'pkexec'
  return new Promise((resolve) => {
    let errors = ''
    const child = spawn(tool, ['pacman', '-U', '--noconfirm', '--', file], { stdio: terminal ? 'inherit' : ['ignore', 'ignore', 'pipe'] })
    child.stderr?.on('data', (chunk) => (errors = (errors + chunk).slice(-2000)))
    child.on('error', (err) => resolve({ code: 127, detail: `${tool}: ${err.message}` }))
    child.on('close', (code) => resolve({ code: code ?? 1, detail: errors.trim().split('\n').pop() || `${tool} (${code})` }))
  })
}
