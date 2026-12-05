import { useEffect, useRef, useState } from 'react'
import { Minus, Plus, ZoomIn, ZoomOut } from 'lucide-react'
import { useStore } from '../state/store'
import type { ZoomAction, ZoomTarget } from '../../shared/types'
import { useT } from '../lib/i18n'

const HIDE_AFTER_MS = 1800

// Indicador de zoom de la barra: aparece cuando la página no está a su zoom normal y, al
// cambiarlo, despliega un momento los botones para ajustarlo.
export default function ZoomControl({ zoomKey, target }: { zoomKey: string; target: ZoomTarget }): JSX.Element | null {
  const t = useT()
  const zoom = useStore((s) => s.zoom[zoomKey])
  const [open, setOpen] = useState(false)
  const [hovered, setHovered] = useState(false)
  // Los cambios anteriores a estar este control en pantalla no deben abrirlo.
  const seen = useRef<{ key: string; bump: number }>({ key: zoomKey, bump: zoom?.bump ?? 0 })

  useEffect(() => {
    const bump = zoom?.bump ?? 0
    if (seen.current.key !== zoomKey) setOpen(false)
    else if (bump > seen.current.bump) setOpen(true)
    seen.current = { key: zoomKey, bump }
  }, [zoomKey, zoom?.bump])

  useEffect(() => {
    if (!open || hovered) return
    const timer = setTimeout(() => setOpen(false), HIDE_AFTER_MS)
    return () => clearTimeout(timer)
  }, [open, hovered, zoom?.bump])

  if (!zoom) return null
  const changed = Math.abs(zoom.factor - zoom.base) > 0.001
  if (!changed && !open) return null
  const percent = `${Math.round(zoom.factor * 100)}%`
  const act = (action: ZoomAction) => (): void => window.socialite.changeZoom(target, action)

  return (
    <div className="zoom-control" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      <button className="zoom-chip" title={t('zoom.label', { n: percent })} aria-label={t('zoom.label', { n: percent })} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {zoom.factor < zoom.base ? <ZoomOut size={12} /> : <ZoomIn size={12} />}
        {percent}
      </button>
      {open && (
        <div className="zoom-popover" role="group" aria-label={t('zoom.label', { n: percent })}>
          <button className="toolbar-icon-btn" title={t('menu.zoomOut')} aria-label={t('menu.zoomOut')} onClick={act('out')}>
            <Minus size={14} />
          </button>
          <output>{percent}</output>
          <button className="toolbar-icon-btn" title={t('menu.zoomIn')} aria-label={t('menu.zoomIn')} onClick={act('in')}>
            <Plus size={14} />
          </button>
          <button className="btn btn-secondary" disabled={!changed} onClick={act('reset')}>
            {t('zoom.reset')}
          </button>
        </div>
      )}
    </div>
  )
}
