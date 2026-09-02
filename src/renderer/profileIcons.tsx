import {
  User,
  Users,
  Briefcase,
  Home,
  Gamepad2,
  Palette,
  BookOpen,
  GraduationCap,
  DollarSign,
  Rocket,
  FlaskConical,
  Headphones,
  Music,
  Camera,
  Film,
  ShoppingBag,
  Plane,
  Dumbbell,
  Utensils,
  PawPrint,
  Building2,
  Code2,
  Heart,
  Star,
  Coffee,
  Gift,
  Leaf,
  Globe,
  Wrench,
  Sparkles,
  type LucideIcon
} from 'lucide-react'
import { COLOR_ICONS } from './colorIcons.generated'

// Iconos monocromo (lucide) — limpios, se tiñen con el color del perfil.
export const PROFILE_ICONS: Record<string, LucideIcon> = {
  User,
  Users,
  Briefcase,
  Home,
  Gamepad2,
  Palette,
  BookOpen,
  GraduationCap,
  DollarSign,
  Rocket,
  FlaskConical,
  Headphones,
  Music,
  Camera,
  Film,
  ShoppingBag,
  Plane,
  Dumbbell,
  Utensils,
  PawPrint,
  Building2,
  Code2,
  Heart,
  Star,
  Coffee,
  Gift,
  Leaf,
  Globe,
  Wrench,
  Sparkles
}

export const PROFILE_ICON_KEYS = Object.keys(PROFILE_ICONS)
export const COLOR_ICON_KEYS = Object.keys(COLOR_ICONS)
export const DEFAULT_PROFILE_ICON = 'User'

// Los iconos a color se guardan con el prefijo "color:" para distinguirlos de los
// iconos monocromo, sin romper perfiles ya guardados (que usan el nombre "pelado").
export function colorIconKey(key: string): string {
  return `color:${key}`
}

export function ProfileIcon({ name, size = 20, color }: { name: string; size?: number; color?: string }): JSX.Element {
  if (name.startsWith('color:')) {
    const key = name.slice('color:'.length)
    const svg = COLOR_ICONS[key] ?? COLOR_ICONS.idea
    return <span style={{ width: size, height: size, display: 'block' }} dangerouslySetInnerHTML={{ __html: svg }} />
  }
  const Icon = PROFILE_ICONS[name] ?? PROFILE_ICONS[DEFAULT_PROFILE_ICON]
  return <Icon size={size} color={color} strokeWidth={2} />
}
