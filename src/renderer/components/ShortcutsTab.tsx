import { useEffect, useState } from 'react'
import { useStore } from '../state/store'
import { useT } from '../lib/i18n'
import { RESERVED_COMBOS, SHORTCUT_DEFS, comboFromKey, conflictWith, effectiveCombos, isValidCombo, type CustomShortcuts, type ShortcutId } from '../../shared/shortcuts'

// "Ctrl++" se parte en "Ctrl" y "+".
const keysOf = (combo: string): string[] => (combo.endsWith('++') ? [...combo.slice(0, -2).split('+'), '+'] : combo.split('+'))

function Keys({ combo }: { combo: string }): JSX.Element {
  return (
    <span className="shortcut-combo">
      {keysOf(combo).map((k, i) => (
        <kbd key={i}>{k}</kbd>
      ))}
    </span>
  )
}

export default function ShortcutsTab(): JSX.Element {
  const t = useT()
  const custom = useStore((s) => s.state.settings.shortcuts) ?? {}
  const [recording, setRecording] = useState<ShortcutId | null>(null)
  const [error, setError] = useState<string | null>(null)

  const save = (next: CustomShortcuts): void => void window.socialite.updateSettings({ shortcuts: next })
  const editable = SHORTCUT_DEFS.filter((d) => !d.fixed)
  const labelOf = (id: ShortcutId): string => t(SHORTCUT_DEFS.find((d) => d.id === id)!.label)

  // Grabando: las teclas llegan aquí (el proceso principal deja de interceptarlas) y en
  // fase de captura, para que Escape cancele sin cerrar los ajustes.
  useEffect(() => {
    if (!recording) return
    window.socialite.setShortcutsPaused(true)
    function onKey(e: KeyboardEvent): void {
      e.preventDefault()
      e.stopPropagation()
      const combo = comboFromKey({ key: e.key, control: e.ctrlKey, meta: e.metaKey, alt: e.altKey, shift: e.shiftKey })
      if (!combo) return
      if (combo === 'Esc') return setRecording(null)
      if (!isValidCombo(combo)) return setError(t('set.sc.invalid'))
      if (RESERVED_COMBOS.has(combo)) return setError(t('set.sc.reserved'))
      const used = conflictWith(combo, recording!, custom)
      if (used) return setError(t('set.sc.conflict', { name: labelOf(used) }))
      save({ ...custom, [recording!]: combo })
      setRecording(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.socialite.setShortcutsPaused(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording, custom])

  function reset(id: ShortcutId): void {
    const { [id]: _dropped, ...rest } = custom
    save(rest)
  }

  return (
    <div data-setting="set.sc.title">
      <h3>{t('set.sc.title')}</h3>
      <p className="section-desc">{t('set.sc.desc')}</p>
      {error && recording && (
        <p className="shortcut-error" role="alert">
          {error}
        </p>
      )}
      {editable.map((d) => {
        const combos = effectiveCombos(d.id, custom)
        return (
          <div className="settings-row shortcut-row" key={d.id}>
            <div className="settings-row-label">{t(d.label)}</div>
            <div className="shortcut-actions">
              {d.id in custom && (
                <button className="btn btn-ghost" onClick={() => reset(d.id)}>
                  {t('set.sc.reset')}
                </button>
              )}
              {combos.length > 0 && (
                <button className="btn btn-ghost" onClick={() => save({ ...custom, [d.id]: '' })}>
                  {t('set.sc.remove')}
                </button>
              )}
              <button
                className={`btn btn-secondary shortcut-key${recording === d.id ? ' recording' : ''}`}
                aria-label={t('set.sc.change', { name: t(d.label) })}
                onClick={() => {
                  setError(null)
                  setRecording(recording === d.id ? null : d.id)
                }}
              >
                {recording === d.id ? t('set.sc.press') : combos.length ? combos.map((c) => <Keys key={c} combo={c} />) : t('set.sc.none')}
              </button>
            </div>
          </div>
        )
      })}
      <div className="settings-row shortcut-row">
        <div className="settings-row-label">{t('sc.service')}</div>
        <Keys combo="Alt+1…9" />
      </div>
      {Object.keys(custom).length > 0 && (
        <button className="btn btn-secondary" style={{ marginTop: 16 }} onClick={() => save({})}>
          {t('set.sc.resetAll')}
        </button>
      )}
    </div>
  )
}
