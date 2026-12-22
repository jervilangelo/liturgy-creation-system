import { authorize, json } from '../server/auth.js'
import { rateLimit } from '../server/rateLimit.js'
import { VIDEO_ID, type VideoResult } from '../shared/youtube.js'

/**
 * Song Preview's YouTube access, for the signed-in workspace only.
 *   GET /api/youtube?q=<search>  YouTube Data API v3 search (embeddable videos), with the key that
 *                                stays on the server (YOUTUBE_API_KEY). Repeated searches are served
 *                                from a 10-minute cache and identical requests share one call.
 *   GET /api/youtube?id=<video>  Title and channel of one video, and whether it can be embedded,
 *                                from YouTube's public oEmbed endpoint (no key or quota needed).
 * Nothing is stored here, and no media passes through: YouTube streams to the player directly.
 */
const SEARCH_TTL = 10 * 60_000
const cache = new Map<string, { at: number; items: VideoResult[] }>()
const inflight = new Map<string, Promise<Response>>()

const decode = (s: string) =>
  s.replace(/&(amp|lt|gt|quot|#39|#x27|apos);/g, (m) => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&#x27;': "'", '&apos;': "'" })[m] ?? m)

async function search(q: string): Promise<Response> {
  const key = process.env.YOUTUBE_API_KEY
  if (!key) return json({ error: 'YouTube search isn’t set up on this server yet. You can still paste a YouTube link.', code: 'not_configured' }, 503)
  const id = q.toLowerCase()
  const hit = cache.get(id)
  if (hit && Date.now() - hit.at < SEARCH_TTL) return json({ items: hit.items, cached: true })
  const pending = inflight.get(id)
  if (pending) return (await pending).clone()
  const run = (async () => {
    const params = new URLSearchParams({
      part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: '12', safeSearch: 'moderate', q, key,
      fields: 'items(id/videoId,snippet(title,channelTitle,thumbnails/medium/url))',
    })
    const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`, { signal: AbortSignal.timeout(8000) }).catch(() => null)
    if (!res) return json({ error: 'YouTube could not be reached. Try again.', code: 'network' }, 502)
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: { errors?: { reason?: string }[] } } | null
      const reason = body?.error?.errors?.[0]?.reason
      if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded' || reason === 'rateLimitExceeded')
        return json({ error: 'YouTube search has reached its daily limit. Paste a YouTube link, or try again tomorrow.', code: 'quota' }, 429)
      console.error('youtube search failed', res.status, reason)
      return json({ error: 'YouTube search isn’t available right now. Try again.', code: 'unavailable' }, 502)
    }
    const data = (await res.json()) as { items?: { id?: { videoId?: string }; snippet?: { title?: string; channelTitle?: string; thumbnails?: { medium?: { url?: string } } } }[] }
    const items: VideoResult[] = (data.items ?? [])
      .filter((i) => VIDEO_ID.test(i.id?.videoId ?? ''))
      .map((i) => ({ id: i.id!.videoId!, title: decode(i.snippet?.title ?? ''), channel: decode(i.snippet?.channelTitle ?? ''), thumbnail: i.snippet?.thumbnails?.medium?.url ?? null }))
    if (cache.size > 300) cache.clear()
    cache.set(id, { at: Date.now(), items })
    return json({ items })
  })()
  inflight.set(id, run)
  try {
    return (await run).clone()
  } finally {
    inflight.delete(id)
  }
}

async function video(id: string): Promise<Response> {
  const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`
  const res = await fetch(url, { signal: AbortSignal.timeout(6000) }).catch(() => null)
  if (!res) return json({ error: 'YouTube could not be reached. Try again.', code: 'network' }, 502)
  if (res.status === 401 || res.status === 403) return json({ error: 'The owner of this video doesn’t allow it to be played in other sites. Open it on YouTube or find another recording.', code: 'not_embeddable' }, 422)
  if (res.status === 404 || res.status === 400) return json({ error: 'This video is private, removed or doesn’t exist.', code: 'unavailable' }, 404)
  if (!res.ok) return json({ error: 'YouTube didn’t answer. Try again.', code: 'unavailable' }, 502)
  const d = (await res.json().catch(() => ({}))) as { title?: string; author_name?: string; thumbnail_url?: string }
  return json({ id, title: d.title ?? '', channel: d.author_name ?? '', thumbnail: d.thumbnail_url ?? null } satisfies VideoResult)
}

export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams
  const id = params.get('id')
  const q = params.get('q')
  const throttle = rateLimit(request, id ? 'youtube-video' : 'youtube-search', id ? 60 : 20)
  if (!throttle.ok) return json({ error: 'Too many requests. Wait a moment and try again.', code: 'rate' }, 429, { 'retry-after': String(throttle.retryAfter) })
  const auth = await authorize(request)
  if (!auth.ok) return json({ error: auth.error }, auth.status)
  if (id !== null) {
    if (!VIDEO_ID.test(id)) return json({ error: 'That isn’t a YouTube video link.', code: 'invalid' }, 400)
    return video(id)
  }
  const query = (q ?? '').replace(/\s+/g, ' ').trim()
  if (query.length < 2 || query.length > 120) return json({ error: 'Type at least two characters to search.', code: 'invalid' }, 400)
  return search(query)
}
