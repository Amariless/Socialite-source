import { useState } from 'react'
import { useT } from '../lib/i18n'
import { useEscapeClose } from '../hooks/useEscapeClose'
import { useFocusTrap } from '../hooks/useFocusTrap'

// Ventana con un único texto: el nombre de un grupo o el estilo propio de una red.
export default function TextDialog({
  title,
  label,
  initial = '',
  multiline = false,
  maxLength,
  allowEmpty = false,
  onSave,
  onClose
}: {
  title: string
  label: string
  initial?: string
  multiline?: boolean
  maxLength: number
  allowEmpty?: boolean
  onSave: (value: string) => void
  onClose: () => void
}): JSX.Element {
  const t = useT()
  useEscapeClose(onClose)
  const trapRef = useFocusTrap<HTMLDivElement>()
  const [value, setValue] = useState(initial)
  const valid = allowEmpty || value.trim() !== ''

  function save(): void {
    if (!valid) return
    onSave(value.trim())
    onClose()
  }

  return (
    <div className="modal-overlay" style={{ zIndex: 70 }} onMouseDown={onClose}>
      <div ref={trapRef} className="modal-card" style={{ width: multiline ? 560 : 380 }} role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{title}</h2>
        </div>
        <div className="modal-body">
          <label className="field-label" htmlFor="text-dialog">
            {label}
          </label>
          {multiline ? (
            <textarea id="text-dialog" className="text-input css-editor" spellCheck={false} autoFocus maxLength={maxLength} value={value} onChange={(e) => setValue(e.target.value)} placeholder={'body { font-size: 15px; }'} />
          ) : (
            <input id="text-dialog" className="text-input" style={{ width: '100%' }} autoFocus maxLength={maxLength} value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
          )}
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button className="btn btn-primary" disabled={!valid} onClick={save}>
            {t('common.save')}
          </button>
        </div>
      </div>
    </div>
  )
}
