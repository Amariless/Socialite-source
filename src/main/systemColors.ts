import { app, nativeTheme, systemPreferences } from 'electron'
import { readFileSync, watch } from 'fs'
import { homedir } from 'os'
import { join } from 'path'

// Colores del escritorio para el tema "Colores del sistema". En KDE se leen completos de
// ~/.config/kdeglobals; en el resto se toma claro u oscuro del sistema y, si hay, el acento
// (Windows y macOS lo dan; GNOME y otros no, y entonces se usa el de la app). Lo que falte
// lo completa la interfaz con su propia paleta.
export interface SystemColors {
  dark: boolean
  window?: string
  view?: string
  text?: string
  accent?: string
}

const hex = (r: number, g: number, b: number): string => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('')

// "61,174,233" → "#3daee9". Cualquier otra cosa no vale.
export function kdeColor(value: string | undefined): string | undefined {
  const m = /^\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/.exec(value ?? '')
  return m ? hex(Number(m[1]), Number(m[2]), Number(m[3])) : undefined
}

// Lee los grupos [Colors:...] de un kdeglobals.
export function parseKdeglobals(text: string): { sections: Record<string, Record<string, string>> } {
  const sections: Record<string, Record<string, string>> = {}
  let current = ''
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    const head = /^\[(.+)\]$/.exec(line)
    if (head) {
      current = head[1]
      sections[current] ??= {}
      continue
    }
    const eq = line.indexOf('=')
    if (current && eq > 0) sections[current][line.slice(0, eq)] = line.slice(eq + 1)
  }
  return { sections }
}

export function kdeColors(text: string): Omit<SystemColors, 'dark'> {
  const { sections } = parseKdeglobals(text)
  return {
    window: kdeColor(sections['Colors:Window']?.BackgroundNormal),
    view: kdeColor(sections['Colors:View']?.BackgroundNormal),
    text: kdeColor(sections['Colors:View']?.ForegroundNormal),
    accent: kdeColor(sections['General']?.AccentColor) ?? kdeColor(sections['Colors:Selection']?.BackgroundNormal)
  }
}

const kdeFile = (): string => join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'kdeglobals')

export function getSystemColors(): SystemColors {
  const out: SystemColors = { dark: nativeTheme.shouldUseDarkColors }
  if (process.platform === 'linux') {
    try {
      Object.assign(out, kdeColors(readFileSync(kdeFile(), 'utf-8')))
    } catch {
      /* sin kdeglobals: no es KDE */
    }
  } else {
    try {
      const accent = systemPreferences.getAccentColor()
      if (/^[0-9a-f]{6,8}$/i.test(accent)) out.accent = `#${accent.slice(0, 6)}`
    } catch {
      /* sin acento disponible */
    }
  }
  return out
}

// Avisa cuando el sistema cambia de colores, sin sondeos: el tema claro/oscuro llega por
// nativeTheme y los colores de KDE por el cambio del propio archivo.
export function watchSystemColors(onChange: () => void): void {
  nativeTheme.on('updated', onChange)
  if (process.platform !== 'linux') return
  let timer: NodeJS.Timeout | null = null
  const later = (): void => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(onChange, 300)
  }
  try {
    // Se vigila la carpeta: KDE reemplaza el archivo entero al guardar.
    watch(join(kdeFile(), '..'), (_e, name) => name === 'kdeglobals' && later()).on('error', () => undefined)
  } catch {
    /* sin carpeta de configuración */
  }
  app.on('before-quit', () => timer && clearTimeout(timer))
}
