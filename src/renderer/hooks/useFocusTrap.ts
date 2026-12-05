import { useEffect, useRef } from 'react'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

// Pila de modales abiertos: si hay uno encima de otro (p.ej. una confirmación sobre
// Ajustes), solo el de más arriba atrapa el foco.
const stack: HTMLElement[] = []

// Mantiene el foco del teclado dentro de un modal mientras está abierto (Tab y
// Shift+Tab dan la vuelta en vez de escapar a la interfaz de debajo) y lo devuelve a
// donde estaba al cerrarlo.
export function useFocusTrap<T extends HTMLElement>(): React.RefObject<T> {
  const ref = useRef<T>(null)

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const root = ref.current
    if (root) stack.push(root)
    // Se enfoca la ventana en sí, no su primer botón: así no aparece marcado (el de cerrar,
    // casi siempre) nada más abrirla. Con Tab se llega al primero.
    if (root && !root.contains(document.activeElement)) {
      root.tabIndex = -1
      root.focus()
    }

    function onKeyDown(e: KeyboardEvent): void {
      if (e.key !== 'Tab' || !root || stack[stack.length - 1] !== root) return
      const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null)
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (e.shiftKey && (active === first || active === root || !root.contains(active))) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && (active === last || !root.contains(active))) {
        e.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      const idx = root ? stack.lastIndexOf(root) : -1
      if (idx !== -1) stack.splice(idx, 1)
      previous?.focus?.()
    }
  }, [])

  return ref
}
