import { getSettings } from './settings'

export function isWithinDnd(): boolean {
  const { dnd, focusUntil } = getSettings()
  if (focusUntil > Date.now()) return true // modo concentración
  if (!dnd.enabled) return false
  const now = new Date()
  const cur = now.getHours() * 60 + now.getMinutes()
  const [sh, sm] = dnd.start.split(':').map(Number)
  const [eh, em] = dnd.end.split(':').map(Number)
  const start = sh * 60 + sm
  const end = eh * 60 + em
  if (start === end) return false
  const days = dnd.days ?? [0, 1, 2, 3, 4, 5, 6]
  const today = now.getDay()
  if (start < end) return days.includes(today) && cur >= start && cur < end
  // Cruza la medianoche: la parte de antes de las 24:00 es del día de inicio; la de
  // después, del día anterior.
  if (cur >= start) return days.includes(today)
  if (cur < end) return days.includes((today + 6) % 7)
  return false
}
