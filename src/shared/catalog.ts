import type { CatalogService } from './types'

// Catálogo curado de servicios. `notifSupport` es orientativo: indica si el sitio
// suele usar la Notification API web (que Socialite puede interceptar y convertir
// en notificaciones nativas) — no todos los servicios la implementan igual.
export const CATALOG: CatalogService[] = [
  // Mensajería
  { id: 'whatsapp', name: 'WhatsApp', url: 'https://web.whatsapp.com', domain: 'web.whatsapp.com', category: 'Mensajería', color: '#25D366', notifSupport: 'good' },
  { id: 'messenger', name: 'Messenger', url: 'https://www.messenger.com', domain: 'messenger.com', category: 'Mensajería', color: '#0084FF', notifSupport: 'good' },
  { id: 'telegram', name: 'Telegram', url: 'https://web.telegram.org/a', domain: 'web.telegram.org', category: 'Mensajería', color: '#26A5E4', notifSupport: 'good' },
  { id: 'discord', name: 'Discord', url: 'https://discord.com/app', domain: 'discord.com', category: 'Mensajería', color: '#5865F2', notifSupport: 'good' },
  { id: 'slack', name: 'Slack', url: 'https://app.slack.com/client', domain: 'slack.com', category: 'Mensajería', color: '#4A154B', notifSupport: 'good' },
  { id: 'signal', name: 'Signal', url: 'https://web.signal.org', domain: 'web.signal.org', category: 'Mensajería', color: '#3A76F0', notifSupport: 'partial', notes: 'Requiere vincular con la app móvil.' },
  { id: 'teams', name: 'Microsoft Teams', url: 'https://teams.microsoft.com', domain: 'teams.microsoft.com', category: 'Mensajería', color: '#6264A7', notifSupport: 'good' },
  { id: 'skype', name: 'Skype', url: 'https://web.skype.com', domain: 'web.skype.com', category: 'Mensajería', color: '#00AFF0', notifSupport: 'partial' },
  { id: 'whatsapp-business', name: 'WhatsApp Business', url: 'https://web.whatsapp.com', domain: 'web.whatsapp.com', category: 'Mensajería', color: '#25D366', notifSupport: 'good', notes: 'Usa la misma web app; vincula tu número Business.' },

  // Redes sociales
  { id: 'facebook', name: 'Facebook', url: 'https://www.facebook.com', domain: 'facebook.com', category: 'Redes sociales', color: '#1877F2', notifSupport: 'good' },
  { id: 'instagram', name: 'Instagram', url: 'https://www.instagram.com', domain: 'instagram.com', category: 'Redes sociales', color: '#E4405F', notifSupport: 'partial' },
  { id: 'x', name: 'X (Twitter)', url: 'https://x.com', domain: 'x.com', category: 'Redes sociales', color: '#000000', notifSupport: 'good' },
  { id: 'tiktok', name: 'TikTok', url: 'https://www.tiktok.com', domain: 'tiktok.com', category: 'Redes sociales', color: '#000000', notifSupport: 'partial' },
  { id: 'threads', name: 'Threads', url: 'https://www.threads.net', domain: 'threads.net', category: 'Redes sociales', color: '#000000', notifSupport: 'partial' },
  { id: 'linkedin', name: 'LinkedIn', url: 'https://www.linkedin.com', domain: 'linkedin.com', category: 'Redes sociales', color: '#0A66C2', notifSupport: 'good' },
  { id: 'reddit', name: 'Reddit', url: 'https://www.reddit.com', domain: 'reddit.com', category: 'Redes sociales', color: '#FF4500', notifSupport: 'good' },
  { id: 'pinterest', name: 'Pinterest', url: 'https://www.pinterest.com', domain: 'pinterest.com', category: 'Redes sociales', color: '#E60023', notifSupport: 'partial' },
  { id: 'snapchat', name: 'Snapchat', url: 'https://web.snapchat.com', domain: 'web.snapchat.com', category: 'Redes sociales', color: '#FFFC00', notifSupport: 'none' },
  { id: 'bluesky', name: 'Bluesky', url: 'https://bsky.app', domain: 'bsky.app', category: 'Redes sociales', color: '#0085FF', notifSupport: 'good' },
  { id: 'mastodon', name: 'Mastodon', url: 'https://mastodon.social', domain: 'mastodon.social', category: 'Redes sociales', color: '#6364FF', notifSupport: 'good', notes: 'Cambia la URL a la de tu instancia desde "Editar".' },

  // Correo
  {
    id: 'outlook',
    name: 'Outlook',
    url: 'https://outlook.live.com/mail/',
    domain: 'outlook.live.com',
    category: 'Correo',
    color: '#0078D4',
    notifSupport: 'good',
    embedMode: 'native',
    notes: 'Se abre en una vista nativa (no la técnica normal) para que Microsoft no bloquee el inicio de sesión.'
  },
  {
    id: 'outlook365',
    name: 'Outlook 365 (empresa)',
    url: 'https://outlook.office.com/mail/',
    domain: 'outlook.office.com',
    category: 'Correo',
    color: '#0078D4',
    notifSupport: 'good',
    embedMode: 'native',
    notes: 'Se abre en una vista nativa (no la técnica normal) para que Microsoft no bloquee el inicio de sesión.'
  },
  { id: 'protonmail', name: 'Proton Mail', url: 'https://mail.proton.me', domain: 'mail.proton.me', category: 'Correo', color: '#6D4AFF', notifSupport: 'good' },
  { id: 'yahoo', name: 'Yahoo Mail', url: 'https://mail.yahoo.com', domain: 'mail.yahoo.com', category: 'Correo', color: '#6001D2', notifSupport: 'partial' },
  { id: 'icloud-mail', name: 'iCloud Mail', url: 'https://www.icloud.com/mail', domain: 'icloud.com', category: 'Correo', color: '#3693F3', notifSupport: 'partial' },

  // Video y streaming
  { id: 'youtube', name: 'YouTube', url: 'https://www.youtube.com', domain: 'youtube.com', category: 'Video', color: '#FF0000', notifSupport: 'good' },
  { id: 'twitch', name: 'Twitch', url: 'https://www.twitch.tv', domain: 'twitch.tv', category: 'Video', color: '#9146FF', notifSupport: 'good' },
  { id: 'netflix', name: 'Netflix', url: 'https://www.netflix.com', domain: 'netflix.com', category: 'Video', color: '#E50914', notifSupport: 'none' },
  { id: 'twitter-video', name: 'YouTube Music', url: 'https://music.youtube.com', domain: 'music.youtube.com', category: 'Video', color: '#FF0000', notifSupport: 'none' },

  // Productividad
  { id: 'gcalendar', name: 'Google Calendar', url: 'https://calendar.google.com', domain: 'calendar.google.com', category: 'Productividad', color: '#4285F4', notifSupport: 'good' },
  { id: 'notion', name: 'Notion', url: 'https://www.notion.so', domain: 'notion.so', category: 'Productividad', color: '#000000', notifSupport: 'partial' },
  { id: 'trello', name: 'Trello', url: 'https://trello.com', domain: 'trello.com', category: 'Productividad', color: '#0079BF', notifSupport: 'good' },
  { id: 'drive', name: 'Google Drive', url: 'https://drive.google.com', domain: 'drive.google.com', category: 'Productividad', color: '#4285F4', notifSupport: 'partial' },
  { id: 'asana', name: 'Asana', url: 'https://app.asana.com', domain: 'asana.com', category: 'Productividad', color: '#F06A6A', notifSupport: 'good' },

  // Música
  { id: 'spotify', name: 'Spotify', url: 'https://open.spotify.com', domain: 'open.spotify.com', category: 'Música', color: '#1DB954', notifSupport: 'none' },
  { id: 'soundcloud', name: 'SoundCloud', url: 'https://soundcloud.com', domain: 'soundcloud.com', category: 'Música', color: '#FF5500', notifSupport: 'none' }
]

// Sitios que el usuario agregó a mano (ver "Añadir sitio personalizado"). Main y
// renderer cargan este módulo por separado (cada uno con su propia copia), así que
// cada proceso registra su lista al arrancar y cada vez que cambia el estado — ver
// registerCustomCatalog en main/index.ts y en renderer/state/store.ts.
let customCatalog: CatalogService[] = []

export function registerCustomCatalog(list: CatalogService[]): void {
  customCatalog = list
}

export function getCatalogEntry(id: string): CatalogService | undefined {
  return CATALOG.find((c) => c.id === id) ?? customCatalog.find((c) => c.id === id)
}

// "Personalizado" va siempre al final, aunque esté vacío — AddServiceModal ya oculta
// las categorías sin resultados, así que no se nota hasta que el usuario agrega algo.
export const CATEGORIES = [...Array.from(new Set(CATALOG.map((c) => c.category))), 'Personalizado']
