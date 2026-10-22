import { useEffect, useRef, useState } from 'react'
import { ChevronUp, ChevronDown, X } from 'lucide-react'

// Buscar en la página (Ctrl+F) y zoom (Ctrl +/-/0) para la red o pestaña que se está
// viendo. Un <webview> no trae barra de búsqueda ni atajos de zoom propios.
// Las redes nativas (Outlook) usan otra vista y quedan fuera.
function visibleWebview(): Electron.WebviewTag | null {
  const all = document.querySelectorAll<Electron.WebviewTag>('.webview-stack webview')
  for (const wv of all) {
    // El contenedor de una red que no se ve tiene display:none → offsetParent es null.
    if (wv.offsetParent !== null) return wv
  }
  return null
}

export default function PageTools(): JSX.Element | null {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [result, setResult] = useState<{ active: number; total: number } | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const targetRef = useRef<Electron.WebviewTag | null>(null)

  function close(): void {
    setOpen(false)
    setResult(null)
    try {
      targetRef.current?.stopFindInPage('clearSelection')
    } catch {
      /* la vista pudo cerrarse */
    }
  }

  useEffect(() => {
    function onAction(e: Event): void {
      const action = (e as CustomEvent<string>).detail
      const wv = visibleWebview()
      if (!wv) return
      if (action === 'find') {
        targetRef.current = wv
        setOpen(true)
        setTimeout(() => inputRef.current?.select(), 0)
        return
      }
      try {
        const level = wv.getZoomLevel()
        if (action === 'zoom-in') wv.setZoomLevel(Math.min(level + 0.5, 4))
        if (action === 'zoom-out') wv.setZoomLevel(Math.max(level - 0.5, -3))
        if (action === 'zoom-reset') wv.setZoomLevel(0)
      } catch {
        /* webview aún sin cargar */
      }
    }
    window.addEventListener('socialite:page-action', onAction)
    return () => window.removeEventListener('socialite:page-action', onAction)
  }, [])

  useEffect(() => {
    const wv = targetRef.current
    if (!open || !wv) return
    function onFound(e: Electron.FoundInPageEvent): void {
      if (e.result.finalUpdate) setResult({ active: e.result.activeMatchOrdinal, total: e.result.matches })
    }
    wv.addEventListener('found-in-page', onFound)
    return () => {
      wv.removeEventListener('found-in-page', onFound)
    }
  }, [open])

  function search(forward = true, next = false): void {
    const wv = targetRef.current
    if (!wv) return
    if (!text) {
      wv.stopFindInPage('clearSelection')
      setResult(null)
      return
    }
    wv.findInPage(text, { forward, findNext: next })
  }

  if (!open) return null
  return (
    <div className="find-bar" role="search">
      <input
        ref={inputRef}
        autoFocus
        aria-label="Buscar en la página"
        placeholder="Buscar en la página"
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          const wv = targetRef.current
          if (!wv) return
          if (e.target.value) wv.findInPage(e.target.value)
          else {
            wv.stopFindInPage('clearSelection')
            setResult(null)
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') search(!e.shiftKey, true)
          if (e.key === 'Escape') close()
        }}
      />
      <span className="find-count" aria-live="polite">
        {result ? `${result.active}/${result.total}` : ''}
      </span>
      <button className="toolbar-icon-btn" aria-label="Anterior" onClick={() => search(false, true)}>
        <ChevronUp size={15} />
      </button>
      <button className="toolbar-icon-btn" aria-label="Siguiente" onClick={() => search(true, true)}>
        <ChevronDown size={15} />
      </button>
      <button className="toolbar-icon-btn" aria-label="Cerrar búsqueda" onClick={close}>
        <X size={15} />
      </button>
    </div>
  )
}
