import { describe, expect, it } from 'vitest'
import { needsX11Restart } from '../src/main/x11'

describe('arranque en X11', () => {
  const wayland = { DISPLAY: ':1', XDG_SESSION_TYPE: 'wayland' }

  it('solo reinicia en Wayland, empaquetada y sin haber elegido ventana', () => {
    expect(needsX11Restart('linux', wayland, ['socialite'], true)).toBe(true)
    expect(needsX11Restart('linux', wayland, ['socialite', '--ozone-platform=x11'], true)).toBe(false)
    expect(needsX11Restart('linux', wayland, ['socialite', '--ozone-platform=wayland'], true)).toBe(false)
    expect(needsX11Restart('linux', wayland, ['electron'], false)).toBe(false)
    expect(needsX11Restart('linux', { DISPLAY: ':0', XDG_SESSION_TYPE: 'x11' }, ['socialite'], true)).toBe(false)
    expect(needsX11Restart('linux', { XDG_SESSION_TYPE: 'wayland' }, ['socialite'], true)).toBe(false)
    expect(needsX11Restart('win32', wayland, ['socialite'], true)).toBe(false)
  })
})
