import { createContext, useContext } from 'react'

// El nombre accesible del interruptor es la etiqueta de la fila de ajustes donde está
// (ver Row en SettingsModal): sin esto un lector de pantalla solo anunciaría "interruptor".
export const SwitchLabelContext = createContext<string | undefined>(undefined)

export default function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }): JSX.Element {
  const rowLabel = useContext(SwitchLabelContext)
  return (
    <button className={`switch${on ? ' on' : ''}`} onClick={() => onChange(!on)} role="switch" aria-checked={on} aria-label={label ?? rowLabel}>
      <span className="knob" />
    </button>
  )
}
