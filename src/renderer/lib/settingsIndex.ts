import type { TKey } from '../../shared/i18n'
import { foldText } from '../../shared/browser'
import type { TFn } from './i18n'

export type SettingsTab = 'general' | 'profiles' | 'notifications' | 'browser' | 'shortcuts' | 'extensions' | 'performance' | 'privacy' | 'about'

export const SETTINGS_TAB_LABEL: Record<SettingsTab, TKey> = {
  general: 'set.tab.general',
  profiles: 'set.tab.profiles',
  notifications: 'set.tab.notifications',
  browser: 'set.tab.browser',
  shortcuts: 'set.tab.shortcuts',
  extensions: 'set.tab.extensions',
  performance: 'set.tab.performance',
  privacy: 'set.tab.privacy',
  about: 'set.tab.about'
}

export interface SettingRef {
  tab: SettingsTab
  // El texto de la fila: también sirve para encontrarla dentro de su sección.
  label: TKey
  desc?: TKey
}

const row = (tab: SettingsTab, label: TKey, desc?: TKey): SettingRef => ({ tab, label, desc })

// Todo lo que se puede buscar en Ajustes (y desde Ctrl K).
export const SETTINGS_INDEX: SettingRef[] = [
  row('general', 'set.language', 'set.language.desc'),
  row('general', 'set.theme', 'set.theme.desc'),
  row('general', 'set.startAtLogin', 'set.startAtLogin.desc'),
  row('general', 'set.hibernate', 'set.hibernate.desc'),
  row('general', 'set.closeToTray', 'set.closeToTray.desc'),
  row('general', 'set.spellcheck', 'set.spellcheck.desc'),
  row('general', 'set.backup', 'set.backup.desc'),
  row('general', 'set.autoBackup', 'set.autoBackup.desc'),
  row('general', 'set.onTop', 'set.onTop.desc'),
  row('shortcuts', 'set.sc.title', 'set.sc.desc'),
  row('performance', 'set.perf.title', 'set.perf.desc'),
  row('general', 'set.loginBrowser', 'set.loginBrowser.desc'),
  row('profiles', 'set.profiles.title', 'set.profiles.desc'),
  row('notifications', 'set.notif.master', 'set.notif.master.desc'),
  row('notifications', 'set.notif.focusClick', 'set.notif.focusClick.desc'),
  row('notifications', 'set.notif.dnd', 'set.notif.dnd.desc'),
  row('notifications', 'set.notif.focus', 'set.notif.focus.idle'),
  row('browser', 'set.zoom', 'set.zoom.desc'),
  row('browser', 'set.search'),
  row('browser', 'set.search.suggest', 'set.search.suggest.desc'),
  row('browser', 'set.bmBar'),
  row('browser', 'set.history.save'),
  row('browser', 'set.startup'),
  row('browser', 'set.tabSleep', 'set.tabSleep.desc'),
  row('browser', 'set.browserDark', 'set.browserDark.desc'),
  row('browser', 'set.downloads.ask'),
  row('browser', 'set.downloads.folder'),
  row('browser', 'set.data.history'),
  row('browser', 'set.data.cookies', 'set.data.cookies.desc'),
  row('extensions', 'set.ext.title', 'set.ext.desc'),
  row('privacy', 'set.privacy.trackers', 'set.privacy.trackers.desc'),
  row('privacy', 'set.privacy.session', 'set.privacy.session.desc'),
  row('privacy', 'set.storage.title', 'set.storage.desc'),
  row('privacy', 'set.storage.limit', 'set.storage.limit.desc'),
  row('about', 'set.about.title')
]

export function findSettings(t: TFn, query: string): SettingRef[] {
  const words = foldText(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  return SETTINGS_INDEX.filter((s) => {
    const text = foldText(`${t(s.label)} ${s.desc ? t(s.desc) : ''} ${t(SETTINGS_TAB_LABEL[s.tab])}`)
    return words.every((w) => text.includes(w))
  })
}
