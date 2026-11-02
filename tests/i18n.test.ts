import { describe, expect, it } from 'vitest'
import { en } from '../src/shared/i18n/en'
import { es } from '../src/shared/i18n/es'
import { pt } from '../src/shared/i18n/pt'
import { fr } from '../src/shared/i18n/fr'
import { de } from '../src/shared/i18n/de'
import { it as itDict } from '../src/shared/i18n/it'
import { categoryKey, noteKey, resolveLang, translate } from '../src/shared/i18n'
import { CATALOG } from '../src/shared/catalog'

const dicts = { es, pt, fr, de, it: itDict }
const placeholders = (s: string): string[] => (s.match(/\{\w+\}/g) ?? []).sort()

describe('diccionarios', () => {
  for (const [lang, dict] of Object.entries(dicts)) {
    it(`${lang} tiene las mismas claves que el inglés`, () => {
      expect(Object.keys(dict).sort()).toEqual(Object.keys(en).sort())
    })
    it(`${lang} conserva los {marcadores} de cada texto`, () => {
      for (const key of Object.keys(en) as (keyof typeof en)[]) {
        expect(placeholders(dict[key]), `${lang}:${key}`).toEqual(placeholders(en[key]))
      }
    })
    it(`${lang} no deja ningún texto vacío`, () => {
      for (const [key, value] of Object.entries(dict)) expect(value.trim(), `${lang}:${key}`).not.toBe('')
    })
  }
})

describe('translate / resolveLang', () => {
  it('sustituye parámetros', () => {
    expect(translate('en', 'sb.logoutTitle', { name: 'Slack' })).toBe('Sign out of Slack?')
    expect(translate('es', 'sb.unreadAria', { name: 'Slack', count: 3 })).toBe('Slack, 3 sin leer')
  })
  it('deja el marcador si falta el parámetro', () => {
    expect(translate('en', 'sb.logoutTitle')).toContain('{name}')
  })
  it('elige el idioma del sistema o inglés', () => {
    expect(resolveLang('auto', 'es-CO')).toBe('es')
    expect(resolveLang('auto', 'pt_BR')).toBe('pt')
    expect(resolveLang('auto', 'ja-JP')).toBe('en')
    expect(resolveLang('de', 'es-ES')).toBe('de')
    expect(resolveLang(undefined, 'fr')).toBe('fr')
  })
})

describe('catálogo', () => {
  it('todas las categorías y notas tienen traducción', () => {
    for (const c of CATALOG) {
      expect(categoryKey(c.category), c.id).not.toBeNull()
      if (c.notes) expect(noteKey(c.id, c.embedMode), c.id).not.toBeNull()
    }
    expect(categoryKey('Personalizado')).toBe('cat.custom')
  })
})
