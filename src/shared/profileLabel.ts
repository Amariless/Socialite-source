import type { Profile } from './types'

// Nombre que se ve de un perfil: el "Personal" por defecto sigue el idioma de la interfaz.
export function profileLabelFor(profile: Pick<Profile, 'name' | 'defaultName'>, t: (key: 'profile.default') => string): string {
  return profile.defaultName ? t('profile.default') : profile.name
}
