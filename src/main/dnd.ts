import { getSettings } from './settings'
import { isWithinSchedule } from './dndSchedule'

export function isWithinDnd(): boolean {
  return isWithinSchedule(getSettings(), new Date())
}
