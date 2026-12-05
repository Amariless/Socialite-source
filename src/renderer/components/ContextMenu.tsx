import { useEffect, useRef, useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import { Check } from 'lucide-react'
import { useStore } from '../state/store'

export interface ContextMenuItem {
  label: string
  onClick: () => void
  icon?: LucideIcon
  danger?: boolean
  disabled?: boolean
  // Marca de "opción activa" (p. ej. el modo oscuro elegido).
  checked?: boolean
  // Línea separadora antes de este elemento.
  separatorBefore?: boolean
}

function viewSignature(s: ReturnType<typeof useStore.getState>): string {
  return [s.mainView, s.activeInstanceId, s.activeBrowserTabId, s.state.settings.activeProfileId, s.settingsOpen, s.addServiceOpen, s.commandPaletteOpen, s.panel, s.confirmRequest !== null].join('|')
}

export default function ContextMenu({
  x,
  y,
  items,
  onClose
}: {
  x: number
  y: number
  items: ContextMenuItem[]
  onClose: () => void
}): JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const [focused, setFocused] = useState(0)

  useEffect(() => {
    function onKey(e: KeyboardEvent): void {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        setFocused((cur) => {
          const dir = e.key === 'ArrowDown' ? 1 : -1
          for (let step = 1; step <= items.length; step++) {
            const next = (cur + dir * step + items.length * 2) % items.length
            if (!items[next].disabled) return next
          }
          return cur
        })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, items])

  useEffect(() => {
    ref.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')[focused]?.focus()
  }, [focused])

  // El menú pertenece a lo que había debajo al abrirlo: si la vista cambia sin pasar por
  // él (un atajo, un aviso, otra ventana), se cierra en vez de quedarse flotando.
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const close = (): void => closeRef.current()
    const initial = viewSignature(useStore.getState())
    const unsubscribe = useStore.subscribe((s) => viewSignature(s) !== initial && close())
    window.addEventListener('blur', close)
    window.addEventListener('resize', close)
    return () => {
      unsubscribe()
      window.removeEventListener('blur', close)
      window.removeEventListener('resize', close)
    }
  }, [])

  const clampedX = Math.max(8, Math.min(x, window.innerWidth - 250))
  const clampedY = Math.max(8, Math.min(y, window.innerHeight - items.length * 38 - 24))

  return (
    <>
      {/* Capa invisible a pantalla completa: un clic (o clic derecho) en cualquier parte
          fuera del menú lo cierra. Un listener en `window` no basta: dentro de una red
          (<webview>) los clics ocurren en otro proceso y nunca llegan hasta aquí. */}
      <div
        className="context-menu-backdrop"
        onMouseDown={onClose}
        onContextMenu={(e) => {
          e.preventDefault()
          onClose()
        }}
      />
      <div ref={ref} className="context-menu" role="menu" style={{ top: clampedY, left: clampedX }}>
        {items.map((item, i) => (
          <div key={i}>
            {item.separatorBefore && <div className="context-menu-sep" role="separator" />}
            <button
              role="menuitem"
              className={`context-menu-item${item.danger ? ' danger' : ''}`}
              disabled={item.disabled}
              tabIndex={i === focused ? 0 : -1}
              onMouseEnter={() => !item.disabled && setFocused(i)}
              onClick={() => {
                item.onClick()
                onClose()
              }}
            >
              <span className="context-menu-icon">{item.icon && <item.icon size={15} />}</span>
              <span className="context-menu-label">{item.label}</span>
              {item.checked && <Check size={14} className="context-menu-check" />}
            </button>
          </div>
        ))}
      </div>
    </>
  )
}
