import { useEffect, useState } from 'react'
import { useStore } from '../state/store'

// Dirección del enlace sobre el que está el ratón, abajo a la izquierda como en los
// navegadores: se ve adónde lleva antes de pulsar.
export default function LinkPreview(): JSX.Element | null {
  const [url, setUrl] = useState('')
  const view = useStore((s) => `${s.mainView}|${s.activeInstanceId}|${s.activeBrowserTabId}|${s.settingsOpen}`)
  useEffect(() => window.socialite.onLinkHover(setUrl), [])
  useEffect(() => setUrl(''), [view])
  if (!/^(https?|mailto):/i.test(url)) return null
  return (
    <div className="link-preview" aria-hidden="true">
      {url.length > 300 ? `${url.slice(0, 300)}…` : url}
    </div>
  )
}
