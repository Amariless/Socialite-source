import { CircleCheck, CircleAlert, Info } from 'lucide-react'
import { useStore } from '../state/store'

// Avisos breves abajo en el centro: confirman lo que acaba de pasar y, si se puede,
// ofrecen deshacerlo.
export default function ToastHost(): JSX.Element {
  const toasts = useStore((s) => s.toasts)
  const dismiss = useStore((s) => s.dismissToast)
  return (
    <div className="toast-host" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast ${toast.kind}`} role={toast.kind === 'error' ? 'alert' : 'status'}>
          {toast.kind === 'success' ? <CircleCheck size={16} /> : toast.kind === 'error' ? <CircleAlert size={16} /> : <Info size={16} />}
          <span className="toast-text">{toast.text}</span>
          {toast.action && (
            <button
              className="toast-action"
              onClick={() => {
                toast.action?.run()
                dismiss(toast.id)
              }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
