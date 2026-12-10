import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { homedir } from 'os'
import { join } from 'path'
import { is } from './is'

// Argumento con el que se lanza al iniciar sesión: arranca en la bandeja, sin abrir la ventana.
export const HIDDEN_ARG = '--hidden'

const desktopFile = (): string => join(process.env['XDG_CONFIG_HOME'] || join(homedir(), '.config'), 'autostart', 'socialite.desktop')

function linuxExecPath(): string {
  // Un AppImage se relanza con su propio archivo, no con el ejecutable temporal de dentro.
  return process.env['APPIMAGE'] || process.execPath
}

// "Iniciar con el sistema". En Windows/macOS lo gestiona Electron; en Linux se escribe (o
// se quita) la entrada estándar de autoarranque de freedesktop, que respetan KDE, GNOME,
// XFCE… En desarrollo nunca se registra nada.
export function applyAutostart(enabled: boolean): void {
  if (is.dev || !app.isPackaged) return
  if (process.platform !== 'linux') {
    app.setLoginItemSettings({ openAtLogin: enabled, args: [HIDDEN_ARG] })
    return
  }
  try {
    if (!enabled) {
      // Solo se quita si existe y es el nuestro.
      if (existsSync(desktopFile()) && readFileSync(desktopFile(), 'utf-8').includes(HIDDEN_ARG)) rmSync(desktopFile(), { force: true })
      return
    }
    const exec = linuxExecPath().replace(/(["\\`$])/g, '\\$1').replace(/%/g, '%%')
    // Si se abrió eligiendo ventana (X11 o Wayland), al iniciar sesión se abre igual.
    const ozone = process.argv.find((a) => a.startsWith('--ozone-platform='))
    const entry = ['[Desktop Entry]', 'Type=Application', 'Name=Socialite', `Exec="${exec}" ${HIDDEN_ARG}${ozone ? ` ${ozone}` : ''}`, 'Icon=socialite', 'Terminal=false', 'X-GNOME-Autostart-enabled=true', ''].join('\n')
    mkdirSync(join(desktopFile(), '..'), { recursive: true })
    writeFileSync(desktopFile(), entry)
  } catch (err) {
    console.warn('[Socialite] autoarranque:', err)
  }
}
