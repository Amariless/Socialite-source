import { describe, expect, it } from 'vitest'
import { isLocalHost, safeHttpUrl } from '../src/main/urls'
import { isTrackerUrl } from '../src/main/trackerBlocklist'
import { browserShortcutFromInput } from '../src/main/shortcuts'
import { isWithinSchedule } from '../src/main/dndSchedule'

const key = (k: string, mods: Partial<Electron.Input> = {}): Electron.Input => ({ type: 'keyDown', key: k, control: false, meta: false, alt: false, shift: false, ...mods }) as Electron.Input

describe('safeHttpUrl', () => {
  it('solo deja pasar http(s)', () => {
    expect(safeHttpUrl('https://example.com/a?b=1')).toBe('https://example.com/a?b=1')
    expect(safeHttpUrl('http://localhost:3000')).toBe('http://localhost:3000/')
  })
  it('rechaza esquemas peligrosos y basura', () => {
    for (const bad of ['file:///etc/passwd', 'smb://host/share', 'javascript:alert(1)', 'data:text/html,hi', 'no es una url', '', null, 42]) {
      expect(safeHttpUrl(bad)).toBeNull()
    }
  })
  it('mailto solo si se permite', () => {
    expect(safeHttpUrl('mailto:a@b.co')).toBeNull()
    expect(safeHttpUrl('mailto:a@b.co', true)).toBe('mailto:a@b.co')
  })
})

describe('isTrackerUrl', () => {
  it('bloquea dominios de rastreo y sus subdominios', () => {
    expect(isTrackerUrl('https://stats.g.doubleclick.net/x')).toBe(true)
    expect(isTrackerUrl('https://www.google-analytics.com/collect')).toBe(true)
  })
  it('bloquea el píxel de Facebook pero no el resto del sitio', () => {
    expect(isTrackerUrl('https://www.facebook.com/tr?id=1')).toBe(true)
    expect(isTrackerUrl('https://www.facebook.com/messages')).toBe(false)
    expect(isTrackerUrl('https://www.facebook.com/translate')).toBe(false)
  })
  it('no toca dominios parecidos ni servicios de notificaciones', () => {
    expect(isTrackerUrl('https://notdoubleclick.net/')).toBe(false)
    expect(isTrackerUrl('https://onesignal.com/api')).toBe(false)
    expect(isTrackerUrl('esto no es una url')).toBe(false)
  })
})

describe('browserShortcutFromInput', () => {
  it('reconoce los atajos de navegador', () => {
    expect(browserShortcutFromInput(key('t', { control: true }))).toBe('new-tab')
    expect(browserShortcutFromInput(key('T', { control: true, shift: true }))).toBe('reopen-tab')
    expect(browserShortcutFromInput(key('w', { control: true }))).toBe('close-tab')
    expect(browserShortcutFromInput(key('l', { control: true }))).toBe('focus-address')
    expect(browserShortcutFromInput(key('Tab', { control: true, shift: true }))).toBe('prev-tab')
    expect(browserShortcutFromInput(key('3', { alt: true }))).toBe('service-3')
    expect(browserShortcutFromInput(key('ArrowLeft', { alt: true }))).toBe('back')
  })
  it('ignora teclas normales y keyUp', () => {
    expect(browserShortcutFromInput(key('t'))).toBeNull()
    expect(browserShortcutFromInput({ ...key('t', { control: true }), type: 'keyUp' } as Electron.Input)).toBeNull()
  })
})

describe('isWithinSchedule', () => {
  const base = { dnd: { enabled: true, start: '22:00', end: '08:00', days: [0, 1, 2, 3, 4, 5, 6] }, focusUntil: 0 }
  // 2023-01-02 fue lunes
  const at = (day: number, h: number, m = 0): Date => new Date(2023, 0, 1 + day, h, m)

  it('apagado: nunca', () => {
    expect(isWithinSchedule({ ...base, dnd: { ...base.dnd, enabled: false } }, at(1, 23))).toBe(false)
  })
  it('horario que cruza la medianoche', () => {
    expect(isWithinSchedule(base, at(1, 23))).toBe(true)
    expect(isWithinSchedule(base, at(2, 7, 59))).toBe(true)
    expect(isWithinSchedule(base, at(2, 8))).toBe(false)
    expect(isWithinSchedule(base, at(1, 12))).toBe(false)
  })
  it('horario dentro del mismo día', () => {
    const day = { ...base, dnd: { ...base.dnd, start: '09:00', end: '17:00' } }
    expect(isWithinSchedule(day, at(1, 9))).toBe(true)
    expect(isWithinSchedule(day, at(1, 17))).toBe(false)
  })
  it('respeta los días (la madrugada cuenta para el día en que empezó)', () => {
    const weekdays = { ...base, dnd: { ...base.dnd, days: [1] } } // solo lunes
    expect(isWithinSchedule(weekdays, at(1, 23))).toBe(true) // lunes 23:00
    expect(isWithinSchedule(weekdays, at(2, 3))).toBe(true) // martes 03:00 (sigue la noche del lunes)
    expect(isWithinSchedule(weekdays, at(2, 23))).toBe(false) // martes 23:00
  })
  it('el modo concentración manda sobre todo', () => {
    const now = at(1, 12)
    expect(isWithinSchedule({ ...base, dnd: { ...base.dnd, enabled: false }, focusUntil: now.getTime() + 60_000 }, now)).toBe(true)
    expect(isWithinSchedule({ ...base, focusUntil: now.getTime() - 1 }, now)).toBe(false)
  })
})

describe('isLocalHost', () => {
  it('reconoce equipos de tu red y deja pasar los sitios públicos', () => {
    for (const h of ['localhost', 'nas', '127.0.0.1', '192.168.1.1', '[::1]', 'router.lan', 'impresora.local', 'wiki.internal', 'casa.home.arpa']) expect(isLocalHost(h), h).toBe(true)
    for (const h of ['web.whatsapp.com', 'mastodon.social', 'local.example.com', 'a.localdomain.org']) expect(isLocalHost(h), h).toBe(false)
  })
})
