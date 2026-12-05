import { memo, useEffect, useRef, useState } from 'react'
import { useStore } from '../state/store'
import type { CatalogService, ServiceInstance } from '../../shared/types'

interface Props {
  profileId: string
  instance: ServiceInstance
  entry: CatalogService
  visible: boolean
  onUnread: (instanceId: string, count: number) => void
  registerReload: (instanceId: string, reload: () => void) => void
}

// Modales/overlays que se pintan por encima de todo salvo de una WebContentsView (esta
// no es una capa HTML normal, así que ningún z-index de la interfaz la tapa): mientras
// alguno esté abierto, la ocultamos para que no se quede "flotando" por delante.
function useAnyOverlayOpen(): boolean {
  return useStore(
    (s) =>
      s.addServiceOpen ||
      s.settingsOpen ||
      s.panel === 'bookmarks' ||
      s.panel === 'history' ||
      s.panel === 'tabs' ||
      s.commandPaletteOpen ||
      s.sidebarResizing ||
      s.contextMenuOpen ||
      s.confirmRequest !== null ||
      s.mainView === 'browser'
  )
}

function NativeViewSlot({ profileId, instance, entry, visible, onUnread, registerReload }: Props): JSX.Element {
  const placeholderRef = useRef<HTMLDivElement | null>(null)
  const createdRef = useRef(false)
  const overlayOpen = useAnyOverlayOpen()
  const noticeHeight = useStore((s) => s.updateNoticeHeight)
  // OJO: `createNativeView` es un IPC asíncrono (invoke). Si mostramos/ocultamos o
  // mandamos el tamaño ANTES de que el proceso principal termine de crear la vista
  // (aunque sea un pelín antes), esos mensajes llegan por canales distintos y pueden
  // adelantarse a la creación — el main los ignora silenciosamente porque la vista
  // "aún no existe" para él, y se queda pegada invisible (o, peor, visible con el
  // tamaño de la última vez, tapando el clic de cualquier otra red). Por eso esperamos
  // la confirmación de que ya se creó antes de mandar cualquier otra orden.
  const [created, setCreated] = useState(false)

  useEffect(() => {
    if (createdRef.current) return
    createdRef.current = true
    let cancelled = false
    window.socialite.createNativeView(profileId, instance.instanceId, entry.url).then(() => {
      if (!cancelled) setCreated(true)
    })
    registerReload(instance.instanceId, () => window.socialite.reloadNativeView(instance.instanceId))

    return () => {
      cancelled = true
      // Se reinicia para que un remontaje (p.ej. el doble efecto de StrictMode en dev) vuelva
      // a crear la vista que acabamos de destruir.
      createdRef.current = false
      setCreated(false)
      window.socialite.destroyNativeView(instance.instanceId)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    return window.socialite.onNativeViewUnread((id, count) => {
      if (id === instance.instanceId) onUnread(id, count)
    })
  }, [instance.instanceId, onUnread])

  useEffect(() => {
    if (!created) return
    window.socialite.setNativeViewVisible(instance.instanceId, visible && !overlayOpen)
  }, [created, instance.instanceId, visible, overlayOpen])

  useEffect(() => {
    if (!created) return
    const el = placeholderRef.current
    if (!el) return

    function syncBounds(): void {
      if (!el) return
      const rect = el.getBoundingClientRect()
      window.socialite.setNativeViewBounds(instance.instanceId, {
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        width: Math.round(rect.width),
        height: Math.round(rect.height)
      })
    }

    syncBounds()
    const observer = new ResizeObserver(syncBounds)
    observer.observe(el)
    window.addEventListener('resize', syncBounds)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', syncBounds)
    }
  }, [created, instance.instanceId])

  return <div ref={placeholderRef} style={{ position: 'absolute', inset: 0, bottom: noticeHeight ? noticeHeight + 16 : 0 }} />
}

export default memo(NativeViewSlot)
