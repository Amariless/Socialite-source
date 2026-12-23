import { readableOn } from '../../shared/browser'

// Colores del escritorio que manda el proceso principal (ver main/systemColors.ts).
export interface SystemColors {
  dark: boolean
  window?: string
  view?: string
  text?: string
  accent?: string
}

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const toHex = (c: number[]): string => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
export const mix = (a: string, b: string, t: number): string => {
  const x = rgb(a)
  const y = rgb(b)
  return toHex(x.map((v, i) => v + (y[i] - v) * t))
}
const lum = (hex: string): number => {
  const lin = (v: number): number => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const [r, g, b] = rgb(hex)
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}
export function contrast(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

// Texto que se lee (4,5:1 como mínimo) sobre `bg`: el del sistema si vale; si no, blanco o negro.
function readable(preferred: string | undefined, bg: string): string {
  return preferred && contrast(preferred, bg) >= 4.5 ? preferred : readableOn(bg)
}

const HEX = /^#[0-9a-f]{6}$/i
const ok = (v: string | undefined): v is string => !!v && HEX.test(v)

// Variables CSS que sobrescriben la paleta de la app. Lo que el sistema no dé se deja a la
// paleta propia (claro u oscuro según el fondo).
export function systemThemeVars(c: SystemColors): { vars: Record<string, string>; dark: boolean } {
  const view = ok(c.view) ? c.view : undefined
  const win = ok(c.window) ? c.window : undefined
  const dark = view ? lum(view) < 0.4 : win ? lum(win) < 0.4 : c.dark
  const vars: Record<string, string> = {}
  if (view) {
    const text = readable(ok(c.text) ? c.text : undefined, view)
    vars['--bg-app'] = view
    vars['--bg-elevated'] = mix(view, text, 0.05)
    vars['--text-primary'] = text
    vars['--text-secondary'] = readable(mix(text, view, 0.25), view)
    vars['--text-tertiary'] = readable(mix(text, view, 0.38), view)
  }
  if (win) vars['--frame'] = win
  if (ok(c.accent)) {
    // El acento se usa de fondo con texto encima y también como color de texto: se aclara u
    // oscurece hasta que lo lea el fondo de la app.
    const base = vars['--bg-app'] ?? (dark ? '#1a1b1e' : '#ffffff')
    let accent = c.accent
    for (let i = 0; i < 8 && contrast(accent, base) < 3; i++) accent = mix(accent, dark ? '#ffffff' : '#000000', 0.15)
    vars['--accent'] = accent
    vars['--accent-contrast'] = readableOn(accent)
  }
  return { vars, dark }
}
