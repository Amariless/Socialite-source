import { describe, it, expect, vi } from 'vitest'

// extensions.ts toca Electron, el almacén y el traductor: aquí solo se prueba la lógica pura.
vi.mock('electron', () => ({ app: { getPath: () => '/tmp' }, net: {} }))
vi.mock('../src/main/store', () => ({ default: { get: () => [], set: () => {} } }))
vi.mock('../src/main/i18n', () => ({ tr: (k: string) => k }))

import { appliesTo, parseStoreId } from '../src/main/extensions'
import type { InstalledExtension } from '../src/shared/types'

const ext = (scope?: InstalledExtension['scope']): InstalledExtension => ({ id: 'x', name: 'X', version: '1', path: '/p', enabled: true, scope })

describe('appliesTo', () => {
  it('sin alcance, o en "todas", va a todas las redes', () => {
    expect(appliesTo(ext(), 'instagram')).toBe(true)
    expect(appliesTo(ext({ mode: 'all', services: ['facebook'] }), 'instagram')).toBe(true)
  })
  it('"solo en" únicamente en las elegidas', () => {
    const e = ext({ mode: 'only', services: ['instagram'] })
    expect(appliesTo(e, 'instagram')).toBe(true)
    expect(appliesTo(e, 'facebook')).toBe(false)
    expect(appliesTo(e, undefined)).toBe(false)
  })
  it('"todas menos" excluye las elegidas', () => {
    const e = ext({ mode: 'except', services: ['instagram'] })
    expect(appliesTo(e, 'instagram')).toBe(false)
    expect(appliesTo(e, 'facebook')).toBe(true)
  })
})

describe('parseStoreId', () => {
  const id = 'eimadpbcbfnmbkopoojfekhnkhdbieeh'
  it('acepta el id suelto y los enlaces de la tienda', () => {
    expect(parseStoreId(id)).toBe(id)
    expect(parseStoreId(`https://chromewebstore.google.com/detail/dark-reader/${id}?hl=es`)).toBe(id)
    expect(parseStoreId(`https://chrome.google.com/webstore/detail/dark-reader/${id}`)).toBe(id)
  })
  it('rechaza lo demás', () => {
    expect(parseStoreId('hola')).toBeNull()
    expect(parseStoreId(`https://evil.example/detail/x/${id}`)).toBeNull()
    expect(parseStoreId('')).toBeNull()
  })
})
