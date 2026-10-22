import { useEffect } from 'react'

// Pila global de modales abiertos: si hay varios anidados (p.ej. "Detectar
// extensiones" sobre "Ajustes"), Escape debe cerrar solo el de más arriba, no
// todos a la vez. Cada modal se apunta al montarse y se borra al desmontarse; al
// presionar Escape, solo el que está en la punta de la pila reacciona.
const stack: Array<() => void> = []

export function useEscapeClose(onClose: () => void): void {
  useEffect(() => {
    stack.push(onClose)

    function onKeyDown(e: KeyboardEvent): void {
      if (e.key !== 'Escape') return
      if (stack[stack.length - 1] === onClose) onClose()
    }

    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      const idx = stack.lastIndexOf(onClose)
      if (idx !== -1) stack.splice(idx, 1)
    }
  }, [onClose])
}
