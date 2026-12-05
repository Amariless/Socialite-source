import { useState } from 'react'
import { Globe } from 'lucide-react'

// Icono de una página; si no hay o no carga (muchos sitios no tienen), el globo.
export default function Favicon({ src, size = 14, className }: { src?: string; size?: number; className?: string }): JSX.Element {
  // Se apunta qué dirección falló (no un sí/no): el error puede llegar antes que un efecto
  // que lo reiniciara, y quedaba la imagen rota.
  const [failed, setFailed] = useState<string>()
  if (!src || failed === src) return <Globe size={size - 1} className={className} />
  return <img src={src} width={size} height={size} className={className} alt="" onError={() => setFailed(src)} />
}
