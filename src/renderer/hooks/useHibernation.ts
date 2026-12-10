import { useEffect } from 'react'
import { useStore } from '../state/store'
import { getCatalogEntry } from '../../shared/catalog'

// Hibernación de redes: una red que lleva rato sin usarse y no necesita estar viva se
// descarga de memoria (igual que cerrarla con Ctrl+W); al volver a abrirla se carga de
// nuevo. Nunca se hiberna una red que:
//  - tenga las notificaciones activas (si no, dejarías de recibir avisos), salvo que se
//    haya elegido "Dormir aunque tenga avisos" para ella,
//  - tenga mensajes sin leer, o esté reproduciendo audio/vídeo,
//  - esté marcada como "mantener siempre activa", o se esté viendo ahora.
// Es decir: solas, solo las redes silenciadas o sin soporte de notificaciones (Netflix,
// Spotify…); las demás, cuando tú lo decides.
const lastActive = new Map<string, number>()
const CHECK_EVERY_MS = 60_000

export function useHibernation(): void {
  useEffect(() => {
    function touch(id: string | null): void {
      if (id) lastActive.set(id, Date.now())
    }

    // Cada vez que cambia la red vista se anota el último momento de uso de la que se
    // deja y de la que se abre.
    const unsubscribe = useStore.subscribe((state, prev) => {
      if (state.activeInstanceId !== prev.activeInstanceId) {
        touch(prev.activeInstanceId)
        touch(state.activeInstanceId)
      }
    })

    function tick(): void {
      const s = useStore.getState()
      const minutes = s.state.settings.hibernateAfterMinutes
      const now = Date.now()
      if (s.mainView === 'service') touch(s.activeInstanceId)
      if (!minutes) return

      for (const id of s.everOpened) {
        if (!lastActive.has(id)) {
          lastActive.set(id, now)
          continue
        }
        if (s.mainView === 'service' && id === s.activeInstanceId) continue
        if (now - (lastActive.get(id) ?? now) < minutes * 60_000) continue

        const inst = s.state.profiles.flatMap((p) => p.services).find((x) => x.instanceId === id)
        const entry = inst ? getCatalogEntry(inst.catalogId) : undefined
        if (!inst || !entry) continue
        if (inst.keepAlive) continue
        if (inst.notificationsEnabled && entry.notifSupport !== 'none' && !inst.sleepWhenIdle) continue
        if ((s.unread[id] ?? 0) > 0) continue

        const wv = document.querySelector<Electron.WebviewTag>(`webview[data-instance="${id}"]`)
        let audible = false
        try {
          audible = !!wv?.isCurrentlyAudible()
        } catch {
          /* el webview aún no está listo */
        }
        if (audible) continue

        s.closeService(id)
        lastActive.delete(id)
      }
    }

    const timer = setInterval(tick, CHECK_EVERY_MS)
    return () => {
      clearInterval(timer)
      unsubscribe()
    }
  }, [])
}
