import { useEffect, useRef } from 'react'
import { TriangleAlert } from 'lucide-react'
import { useStore } from '../state/store'
import { useEscapeClose } from '../hooks/useEscapeClose'
import { useFocusTrap } from '../hooks/useFocusTrap'
import { useT } from '../lib/i18n'

// Diálogo de confirmación propio de la app — mismo estilo que el resto de modales y
// sin depender del confirm() del sistema (que cambia de aspecto según el escritorio).
export default function ConfirmDialog(): JSX.Element | null {
  const request = useStore((s) => s.confirmRequest)
  const resolveConfirm = useStore((s) => s.resolveConfirm)
  if (!request) return null
  return <Dialog request={request} onResolve={resolveConfirm} />
}

function Dialog({
  request,
  onResolve
}: {
  request: NonNullable<ReturnType<typeof useStore.getState>['confirmRequest']>
  onResolve: (ok: boolean) => void
}): JSX.Element {
  const t = useT()
  const cancelRef = useRef<HTMLButtonElement | null>(null)
  useEscapeClose(() => onResolve(false))
  const trapRef = useFocusTrap<HTMLDivElement>()

  // El foco empieza en "Cancelar": una acción destructiva nunca debe quedar a un
  // Enter de distancia por accidente.
  useEffect(() => {
    cancelRef.current?.focus()
  }, [])

  return (
    <div className="modal-overlay confirm-overlay" onMouseDown={() => onResolve(false)}>
      <div
        ref={trapRef}
        className="modal-card confirm-card"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-message"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="confirm-body">
          <div className={`confirm-icon${request.danger ? ' danger' : ''}`}>
            <TriangleAlert size={20} />
          </div>
          <div>
            <h2 id="confirm-title">{request.title}</h2>
            <p id="confirm-message">{request.message}</p>
          </div>
        </div>
        <div className="modal-footer">
          <button ref={cancelRef} className="btn btn-secondary" onClick={() => onResolve(false)}>
            {t('common.cancel')}
          </button>
          <button className={`btn ${request.danger ? 'btn-danger-solid' : 'btn-primary'}`} onClick={() => onResolve(true)}>
            {request.confirmLabel ?? t('common.ok')}
          </button>
        </div>
      </div>
    </div>
  )
}
