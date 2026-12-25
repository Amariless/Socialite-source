import { afterEach, describe, expect, it, vi } from 'vitest'
import { popupKind } from '../src/main/urls'
import { retryDelayMs } from '../src/shared/browser'

describe('ventanas emergentes', () => {
  const login = 'https://accounts.ejemplo.org/oauth'
  it('el popup de «Entrar con…» es una ventana de verdad', () => {
    expect(popupKind(login, 'new-window', 'width=500,height=600', true)).toBe('window')
    expect(popupKind('about:blank', 'new-window', 'width=500,height=600', true)).toBe('window')
  })
  it('un enlace normal sigue yendo a una pestaña', () => {
    expect(popupKind(login, 'foreground-tab', '', true)).toBe('tab')
    expect(popupKind(login, 'new-window', '', true)).toBe('tab') // Mayús + clic
    expect(popupKind(login, 'new-window', 'noopener,width=500', true)).toBe('tab')
  })
  it('sin clic reciente, o con otro protocolo, nada', () => {
    expect(popupKind(login, 'new-window', 'width=500', false)).toBe('deny')
    expect(popupKind('file:///etc/passwd', 'new-window', 'width=500', true)).toBe('deny')
  })
})

describe('red que se corta', () => {
  it('reintenta lo que es de conexión, cada vez más espaciado', () => {
    expect([0, 1, 2, 3, 9].map((n) => retryDelayMs(-106, n))).toEqual([5000, 15000, 30000, 60000, 60000])
    for (const code of [-21, -105, -102, -118]) expect(retryDelayMs(code, 0), String(code)).toBe(5000)
  })
  it('no reintenta un certificado malo ni otros errores', () => {
    expect(retryDelayMs(-202, 0)).toBeNull()
    expect(retryDelayMs(-20, 0)).toBeNull()
  })
})

describe('pestañas guardadas', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })
  it('se guardan aunque la interfaz no pare de cambiar (una descarga avanzando)', async () => {
    const save = vi.fn()
    vi.stubGlobal('window', { location: { search: '' }, socialite: { saveBrowserSession: save } })
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined })
    vi.useFakeTimers()
    const { useStore, startSessionSaver } = await import('../src/renderer/state/store')
    startSessionSaver()
    useStore.setState({ browserTabs: [{ id: 't', profileId: 'p', url: 'https://ejemplo.org/', title: 'x', loading: false, createdAt: 0 }] })
    for (let i = 0; i < 20; i++) {
      await vi.advanceTimersByTimeAsync(250)
      useStore.setState({ unread: { a: i } })
    }
    expect(save).toHaveBeenCalledWith([expect.objectContaining({ url: 'https://ejemplo.org/' })])
  })
})
