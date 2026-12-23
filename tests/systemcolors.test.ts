import { describe, it, expect, vi } from 'vitest'

vi.mock('electron', () => ({ app: { on: () => undefined }, nativeTheme: { shouldUseDarkColors: true, on: () => undefined }, systemPreferences: {} }))

import { kdeColor, kdeColors } from '../src/main/systemColors'
import { systemThemeVars, contrast } from '../src/renderer/lib/systemTheme'

const KDE = `[Colors:Window]
BackgroundNormal=239,240,241
ForegroundNormal=35,38,39

[Colors:View]
BackgroundNormal=252,252,252
ForegroundNormal=35,38,39

[Colors:Selection]
BackgroundNormal=61,174,233

[General]
AccentColor=146,110,203
`

describe('colores del sistema', () => {
  it('lee los colores de kdeglobals', () => {
    expect(kdeColor('61,174,233')).toBe('#3daee9')
    expect(kdeColor('basura')).toBeUndefined()
    expect(kdeColors(KDE)).toEqual({ window: '#eff0f1', view: '#fcfcfc', text: '#232627', accent: '#926ecb' })
  })
  it('sin AccentColor usa el fondo de la selección', () => {
    expect(kdeColors(KDE.replace(/AccentColor=.*/, '')).accent).toBe('#3daee9')
  })
  it('el texto siempre llega a 4,5:1', () => {
    const { vars } = systemThemeVars({ dark: false, view: '#f5f5f5', text: '#e0e0e0', window: '#dddddd', accent: '#ffff00' })
    expect(contrast(vars['--text-primary'], '#f5f5f5')).toBeGreaterThanOrEqual(4.5)
    expect(contrast(vars['--text-secondary'], '#f5f5f5')).toBeGreaterThanOrEqual(4.5)
    expect(contrast(vars['--text-tertiary'], '#f5f5f5')).toBeGreaterThanOrEqual(4.5)
  })
  it('decide claro u oscuro por el fondo', () => {
    expect(systemThemeVars({ dark: false, view: '#1b1e20' }).dark).toBe(true)
    expect(systemThemeVars({ dark: true, view: '#fcfcfc' }).dark).toBe(false)
  })
  it('sin datos del sistema no toca nada', () => {
    expect(systemThemeVars({ dark: true }).vars).toEqual({})
  })
})
