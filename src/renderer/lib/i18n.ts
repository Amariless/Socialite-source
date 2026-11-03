import { useMemo } from 'react'
import { resolveLang, translate, type Lang, type TKey } from '../../shared/i18n'
import type { Profile } from '../../shared/types'
import { profileLabelFor } from '../../shared/profileLabel'
import { useStore } from '../state/store'

export type TFn = (key: TKey, params?: Record<string, string | number>) => string

function currentLang(): Lang {
  return resolveLang(useStore.getState().state.settings.language, navigator.language)
}

// Idioma activo, reactivo: cambia al instante cuando se elige otro en Ajustes.
export function useLang(): Lang {
  return useStore((s) => resolveLang(s.state.settings.language, navigator.language))
}

export function useT(): TFn {
  const lang = useLang()
  return useMemo<TFn>(() => (key, params) => translate(lang, key, params), [lang])
}

// Nombre que se ve de un perfil: el "Personal" por defecto sigue el idioma de la interfaz.
export function profileLabel(profile: Pick<Profile, 'name' | 'defaultName'>, t: TFn): string {
  return profileLabelFor(profile, t)
}

// Para código fuera de componentes (el store, callbacks).
export const tr: TFn = (key, params) => translate(currentLang(), key, params)
