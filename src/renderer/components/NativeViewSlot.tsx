import { useEffect, useRef } from 'react'
import { useStore } from '../state/store'
import type { CatalogService, ServiceInstance } from '../../shared/types'

interface Props {
  profileId: string
  instance: ServiceInstance
  entry: CatalogService
  visible: boolean
  onUnread: (count: number) => void
  registerReload: (instanceId: string, reload: () => void) => void
}

// Modales/overlays que se pintan por encima de todo salvo de una WebContentsView (esta
// no es una capa HTML normal, así que ningún z-index de la interfaz la tapa): mientras
// alguno esté abierto, la ocultamos para que no se quede "flotando" por delante.
function useAnyOverlayOpen(): boolean {
  return useStore(
    (s) => s.addServiceOpen || s.settingsOpen || s.commandPaletteOpen || s.inboxOpen || s.sidebarResizing || s.contextMenuOpen
  )
}

export default function NativeViewSlot({ profileId, instance, entry, visible, onUnread, registerReload }: Props): JSX.Element {
  const placeholderRef = useRef<HTMLDivElement | null>(null)
  const createdRef = useRef(false)
  const overlayOpen = useAnyOverlayOpen()

  useEffect(() => {
    if (createdRef.current) return
    createdRef.current = true
    window.socialite.createNativeView(profileId, instance.instanceId, entry.url)
    registerReload(instance.instanceId, () => window.socialite.reloadNativeView(instance.instanceId))

    return () => {
      window.socialite.destroyNativeView(instance.instanceId)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    return window.socialite.onNativeViewUnread((id, count) => {
      if (id === instance.instanceId) onUnread(count)
    })
  }, [instance.instanceId, onUnread])

  useEffect(() => {
    window.socialite.setNativeViewVisible(instance.instanceId, visible && !overlayOpen)
  }, [instance.instanceId, visible, overlayOpen])

  useEffect(() => {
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
  }, [instance.instanceId])

  return <div ref={placeholderRef} style={{ position: 'absolute', inset: 0 }} />
}
