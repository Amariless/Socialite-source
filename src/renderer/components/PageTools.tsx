import { useEffect, useRef, useState } from 'react'
import { ChevronUp, ChevronDown, X } from 'lucide-react'
import { visibleWebview } from '../lib/webview'
import { useStore } from '../state/store'
import { useT } from '../lib/i18n'

// Buscar en la página (Ctrl+F) y atajos de zoom (Ctrl +/-/0) para la red o pestaña que se
// está viendo. Un <webview> no trae barra de búsqueda ni atajos de zoom propios.
// En las redes nativas (Outlook) no hay búsqueda.
export default function PageTools(): JSX.Element | null {
  const t = useT()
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
      if (action !== 'find') {
        // El zoom lo lleva el proceso principal (ver main/zoom.ts).
        const s = useStore.getState()
        const zoomAction = action === 'zoom-in' ? 'in' : action === 'zoom-out' ? 'out' : 'reset'
        if (s.mainView === 'service') {
          if (s.activeInstanceId) window.socialite.changeZoom({ instanceId: s.activeInstanceId }, zoomAction)
          return
        }
        const wcId = s.browserTabs.find((x) => x.id === s.activeBrowserTabId)?.wcId
        if (wcId !== undefined) window.socialite.changeZoom({ wcId }, zoomAction)
        return
      }
      const wv = visibleWebview()
      if (!wv) return
      targetRef.current = wv
      setOpen(true)
      setTimeout(() => inputRef.current?.select(), 0)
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
        aria-label={t('find.label')}
        placeholder={t('find.label')}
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
      <button className="toolbar-icon-btn" aria-label={t('find.prev')} onClick={() => search(false, true)}>
        <ChevronUp size={15} />
      </button>
      <button className="toolbar-icon-btn" aria-label={t('find.next')} onClick={() => search(true, true)}>
        <ChevronDown size={15} />
      </button>
      <button className="toolbar-icon-btn" aria-label={t('find.close')} onClick={close}>
        <X size={15} />
      </button>
    </div>
  )
}
