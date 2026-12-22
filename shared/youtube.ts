/**
 * YouTube video identifiers from what people paste: watch, youtu.be, embed, shorts and live links,
 * the music subdomain and the no-cookie host, or a bare 11-character ID. Anything else is rejected,
 * so only a validated ID ever reaches the player or the database.
 */
export const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/
const HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'www.youtube-nocookie.com', 'youtube-nocookie.com'])

export function youtubeId(input: string): string | null {
  const raw = input.trim()
  if (VIDEO_ID.test(raw)) return raw
  let url: URL
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  if (!HOSTS.has(url.hostname.toLowerCase())) return null
  const parts = url.pathname.split('/').filter(Boolean)
  let id: string | null | undefined = null
  if (url.hostname.toLowerCase() === 'youtu.be') id = parts[0]
  else if (parts[0] === 'watch') id = url.searchParams.get('v')
  else if (['embed', 'shorts', 'live', 'v', 'e'].includes(parts[0] ?? '')) id = parts[1]
  return id && VIDEO_ID.test(id) ? id : null
}

/** Looks like the person pasted a link, so a search would be the wrong answer. */
export const looksLikeUrl = (input: string) => /^(https?:\/\/|www\.|youtu\.?be|m\.youtube|music\.youtube|youtube\.com)/i.test(input.trim())

export interface VideoResult {
  id: string
  title: string
  channel: string
  thumbnail: string | null
}
