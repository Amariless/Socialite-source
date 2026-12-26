import { describe, expect, it } from 'vitest'
import {
  buildBookmarksHtml,
  displayUrl,
  hostColor,
  isDarkColor,
  isHexColor,
  isRunnableFile,
  isValidSearchTemplate,
  looksLikeUrl,
  normalizeSiteUrl,
  parseBookmarksHtml,
  parseSuggestions,
  rankLocal,
  itemHost,
  resolveInput,
  searchUrl,
  loadErrorKind,
  foldText,
  searchEngineName,
  stripHash,
  stepZoom,
  ZOOM_STEPS,
  type SearchPrefs
} from '../src/shared/browser'
import { browserShortcutFromInput } from '../src/main/shortcuts'

const google: SearchPrefs = { searchEngine: 'google', customSearchUrl: '' }

describe('resolveInput', () => {
  it('deja las URL tal cual y completa las que no llevan protocolo', () => {
    expect(resolveInput('https://example.com/a?b=1', google)).toBe('https://example.com/a?b=1')
    expect(resolveInput('example.com', google)).toBe('https://example.com')
    expect(resolveInput('  sub.example.co.uk/path?q=1  ', google)).toBe('https://sub.example.co.uk/path?q=1')
  })
  it('localhost y direcciones IP van por http', () => {
    expect(resolveInput('localhost:5173', google)).toBe('http://localhost:5173')
    expect(resolveInput('192.168.1.10:8080/admin', google)).toBe('http://192.168.1.10:8080/admin')
  })
  it('lo demás es una búsqueda en el buscador elegido', () => {
    expect(resolveInput('gatos graciosos', google)).toBe('https://www.google.com/search?q=gatos%20graciosos')
    expect(resolveInput('gatos', { searchEngine: 'duckduckgo', customSearchUrl: '' })).toBe('https://duckduckgo.com/?q=gatos')
    expect(resolveInput('hola mundo.com', google)).toContain('search?q=')
  })
  it('nunca carga javascript:, file: ni data:', () => {
    for (const bad of ['javascript:alert(1)', 'file:///etc/passwd', 'data:text/html,hi']) {
      expect(resolveInput(bad, google)).toMatch(/^https:\/\/www\.google\.com\/search\?q=/)
    }
  })
  it('vacío no carga nada, about:blank se respeta', () => {
    expect(resolveInput('   ', google)).toBeNull()
    expect(resolveInput('about:blank', google)).toBe('about:blank')
  })
  it('usa la plantilla propia solo si es válida', () => {
    const custom: SearchPrefs = { searchEngine: 'custom', customSearchUrl: 'https://example.org/s?term=%s' }
    expect(resolveInput('a b', custom)).toBe('https://example.org/s?term=a%20b')
    expect(resolveInput('a', { searchEngine: 'custom', customSearchUrl: 'javascript:%s' })).toContain('google.com')
    expect(searchEngineName(custom)).toBe('example.org')
  })
})

describe('isValidSearchTemplate', () => {
  it('exige http(s) y %s', () => {
    expect(isValidSearchTemplate('https://a.com/?q=%s')).toBe(true)
    expect(isValidSearchTemplate('https://a.com/?q=')).toBe(false)
    expect(isValidSearchTemplate('ftp://a.com/%s')).toBe(false)
    expect(isValidSearchTemplate(42)).toBe(false)
  })
})

describe('parseSuggestions', () => {
  it('lee el formato OpenSearch y descarta lo repetido o raro', () => {
    expect(parseSuggestions(['ele', ['electrón', 'ELE', 'electrón', '', 'eléctrico']])).toEqual(['electrón', 'eléctrico'])
  })
  it('basura → lista vacía', () => {
    expect(parseSuggestions(null)).toEqual([])
    expect(parseSuggestions({ a: 1 })).toEqual([])
    expect(parseSuggestions(['x', 'no es lista'])).toEqual([])
  })
  it('respeta el límite', () => {
    expect(parseSuggestions(['q', Array.from({ length: 20 }, (_, i) => `s${i}`)], 3)).toHaveLength(3)
  })
})

describe('rankLocal', () => {
  const now = Date.now()
  const bookmarks = [{ url: 'https://github.com/', title: 'GitHub' }]
  const history = [
    { url: 'https://github.com/', title: 'GitHub', visits: 3, lastVisit: now },
    { url: 'https://example.com/github-tips', title: 'Tips', visits: 50, lastVisit: now },
    { url: 'https://news.org/', title: 'News', visits: 9, lastVisit: now }
  ]
  it('exige todas las palabras y no repite una página marcada y visitada', () => {
    const out = rankLocal('git', bookmarks, history, 5, now)
    expect(out.map((s) => s.text)).toEqual(['https://github.com/', 'https://example.com/github-tips'])
    expect(out[0].kind).toBe('bookmark')
    expect(rankLocal('github tips', bookmarks, history, 5, now).map((s) => s.text)).toEqual(['https://example.com/github-tips'])
  })
  it('consulta vacía → nada', () => {
    expect(rankLocal('  ', bookmarks, history)).toEqual([])
  })
})

describe('marcadores en HTML', () => {
  it('exportar e importar da lo mismo, con caracteres especiales', () => {
    const list = [
      { url: 'https://a.com/?x=1&y=2', title: 'A & "B" <c>', createdAt: 1_700_000_000_000 },
      { url: 'https://b.org/', title: 'Bé', createdAt: 1_700_000_100_000 }
    ]
    const parsed = parseBookmarksHtml(buildBookmarksHtml(list))
    expect(parsed.map((p) => [p.url, p.title])).toEqual(list.map((l) => [l.url, l.title]))
    expect(parsed[0].addedAt).toBe(1_700_000_000_000)
  })
  it('ignora enlaces que no son http(s)', () => {
    const html = '<DL><DT><A HREF="javascript:alert(1)">x</A><DT><A HREF="https://ok.com">ok</A></DL>'
    expect(parseBookmarksHtml(html).map((p) => p.url)).toEqual(['https://ok.com'])
  })
})

describe('utilidades', () => {
  it('stripHash y displayUrl', () => {
    expect(stripHash('https://a.com/x#frag')).toBe('https://a.com/x')
    expect(displayUrl('https://www.a.com/')).toBe('a.com')
    expect(displayUrl('https://www.a.com/x?y=1')).toBe('a.com/x?y=1')
  })
  it('no abre ejecutables desde las descargas', () => {
    for (const f of ['setup.exe', 'run.sh', 'x.AppImage', 'a.desktop', 'm.msi']) expect(isRunnableFile(f)).toBe(true)
    for (const f of ['foto.png', 'informe.pdf', 'nota.txt']) expect(isRunnableFile(f)).toBe(false)
  })
})

describe('atajos del navegador', () => {
  const key = (k: string, mods: Partial<Electron.Input> = {}): Electron.Input => ({ type: 'keyDown', key: k, control: true, meta: false, alt: false, shift: false, ...mods }) as Electron.Input
  it('los atajos de marcadores, historial o imprimir solo se interceptan en el navegador', () => {
    expect(browserShortcutFromInput(key('d'))).toBeNull()
    expect(browserShortcutFromInput(key('d'), true)).toBe('bookmark')
    expect(browserShortcutFromInput(key('h'), true)).toBe('history')
    expect(browserShortcutFromInput(key('j'), true)).toBe('downloads')
    expect(browserShortcutFromInput(key('p'), true)).toBe('print')
    expect(browserShortcutFromInput(key('o', { shift: true }), true)).toBe('bookmarks-manager')
    expect(browserShortcutFromInput(key('a', { shift: true }), true)).toBe('tab-list')
    expect(browserShortcutFromInput(key('a', { shift: true }), false)).toBeNull()
  })
  it('pestaña privada y recarga forzada valen en cualquier vista', () => {
    expect(browserShortcutFromInput(key('n', { shift: true }))).toBe('private-tab')
    expect(browserShortcutFromInput(key('r', { shift: true }))).toBe('hard-reload')
    expect(browserShortcutFromInput(key('r'))).toBe('reload')
    expect(browserShortcutFromInput(key('F5', { control: false }))).toBe('reload')
  })
})

describe('zoom', () => {
  it('avanza y retrocede por los escalones y se queda en los extremos', () => {
    expect(stepZoom(1, 'in')).toBe(1.1)
    expect(stepZoom(1, 'out')).toBe(0.9)
    expect(stepZoom(1.2, 'in')).toBe(1.25)
    expect(stepZoom(1.2, 'out')).toBe(1.1)
    expect(stepZoom(ZOOM_STEPS[ZOOM_STEPS.length - 1], 'in')).toBe(5)
    expect(stepZoom(ZOOM_STEPS[0], 'out')).toBe(0.25)
  })
  it('se reconoce desde el teclado, dentro y fuera del navegador', () => {
    const key = (k: string): Electron.Input => ({ type: 'keyDown', key: k, control: true, meta: false, alt: false, shift: false }) as Electron.Input
    expect(browserShortcutFromInput(key('+'))).toBe('zoom-in')
    expect(browserShortcutFromInput(key('='))).toBe('zoom-in')
    expect(browserShortcutFromInput(key('-'))).toBe('zoom-out')
    expect(browserShortcutFromInput(key('0'))).toBe('zoom-reset')
  })
})

describe('accesos y pestaña nueva', () => {
  it('looksLikeUrl distingue direcciones de búsquedas', () => {
    for (const ok of ['example.com', 'https://a.b/c', 'localhost:3000', '10.0.0.1', 'sub.dominio.es/ruta?x=1']) expect(looksLikeUrl(ok)).toBe(true)
    for (const no of ['gatos graciosos', 'hola', '', 'a b.com']) expect(looksLikeUrl(no)).toBe(false)
  })
  it('normalizeSiteUrl completa el protocolo y rechaza lo que no es una dirección', () => {
    expect(normalizeSiteUrl('example.com/x')).toBe('https://example.com/x')
    expect(normalizeSiteUrl('http://localhost:8080')).toBe('http://localhost:8080/')
    expect(normalizeSiteUrl('javascript:alert(1)')).toBeNull()
    expect(normalizeSiteUrl('solo texto')).toBeNull()
  })
  it('colores de fondo', () => {
    expect(isHexColor('#a1B2c3')).toBe(true)
    for (const bad of ['red', '#fff', '#12345g', 'url(x)', 5, null]) expect(isHexColor(bad)).toBe(false)
    expect(isDarkColor('#15181d')).toBe(true)
    expect(isDarkColor('#f3eee4')).toBe(false)
  })
  it('hostColor es estable', () => {
    expect(hostColor('github.com')).toBe(hostColor('github.com'))
    expect(hostColor('github.com')).not.toBe(hostColor('example.org'))
  })
})

describe('páginas que no cargan', () => {
  it('explica cada tipo de fallo a partir del código de Chromium', () => {
    expect(loadErrorKind(-106)).toBe('offline')
    expect(loadErrorKind(-105)).toBe('dns')
    expect(loadErrorKind(-102)).toBe('refused')
    expect(loadErrorKind(-118)).toBe('timeout')
    expect(loadErrorKind(-201)).toBe('certificate')
    expect(loadErrorKind(-9999)).toBe('generic')
  })
  it('busca el texto aunque parezca una dirección', () => {
    expect(searchUrl('ejemplo.com', { searchEngine: 'duckduckgo', customSearchUrl: '' })).toContain('q=ejemplo.com')
  })
})

describe('foldText', () => {
  it('ignora mayúsculas y tildes', () => {
    expect(foldText('Música Ñandú')).toBe('musica nandu')
  })
})

describe('itemHost', () => {
  it('recuerda el dominio y lo rehace si cambia la dirección del marcador', () => {
    const marcador = { url: 'https://www.ejemplo.com/a' }
    expect(itemHost(marcador)).toBe('ejemplo.com')
    expect(itemHost(marcador)).toBe('ejemplo.com')
    marcador.url = 'https://otro.org/b'
    expect(itemHost(marcador)).toBe('otro.org')
  })
})
