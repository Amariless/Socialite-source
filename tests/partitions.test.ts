import { describe, expect, it } from 'vitest'
import { expectedDirNames, isOrphanDirName } from '../src/main/partitionNames'
import { profileLabelFor } from '../src/shared/profileLabel'

const profiles = [{ id: 'RHYuA7_Y', services: [{ instanceId: 'RM2hriOhq6' }, { instanceId: 'lN9RF5F-IU' }, { instanceId: '_5CfT8KAnC' }] }]
const expected = expectedDirNames(profiles, '__browser__')

describe('carpetas de sesión', () => {
  it('reconoce las de las redes actuales (minúsculas, guion, guion bajo inicial)', () => {
    for (const dir of ['rhyua7_y__rm2hriohq6', 'rhyua7_y__ln9rf5f-iu', 'rhyua7_y___5cft8kanc', 'rhyua7_y____browser__']) {
      expect(isOrphanDirName(dir, expected), dir).toBe(false)
    }
  })
  it('marca como huérfanas las que no pertenecen a nadie', () => {
    expect(isOrphanDirName('rhyua7_y__oc1g1edtqn', expected)).toBe(true)
    expect(isOrphanDirName('6tuqftdk____browser__', expected)).toBe(true)
  })
  it('nunca toca nombres raros', () => {
    for (const dir of ['Weird Name', 'a%2Fb', 'x.y', '']) expect(isOrphanDirName(dir, expected), dir).toBe(false)
  })
})

describe('nombre del perfil por defecto', () => {
  const t = (k: string): string => (k === 'profile.default' ? 'Privat' : k)
  it('se traduce mientras no se renombre', () => {
    expect(profileLabelFor({ name: 'Personal', defaultName: true }, t)).toBe('Privat')
  })
  it('respeta el nombre elegido', () => {
    expect(profileLabelFor({ name: 'Trabajo', defaultName: false }, t)).toBe('Trabajo')
    expect(profileLabelFor({ name: 'Personal' }, t)).toBe('Personal')
  })
})
