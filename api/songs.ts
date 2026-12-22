import { authorize, json } from '../server/auth.js'
import { readSongs, sheetsConfig } from '../server/googleSheets.js'
import { rateLimit } from '../server/rateLimit.js'
import { tracked } from '../server/monitor.js'

/** GET /api/songs — the live SongList with direct Lyrics / Chords links. Signed-in planning account only. */
/** Recorded for the Admin Console's Synchronization Activity. */
export const GET = tracked({ operation: 'SongList retrieval', source: 'SongList (Google Sheets)', destination: 'Liturgy Planning' }, handleGET)

async function handleGET(request: Request): Promise<Response> {
  const limited = rateLimit(request, 'songs', 60)
  if (!limited.ok) return json({ error: 'Too many requests. Try again shortly.' }, 429, { 'retry-after': String(limited.retryAfter) })
  const auth = await authorize(request)
  if (!auth.ok) return json({ error: auth.error }, auth.status)
  const config = sheetsConfig(request)
  if (!config) return json({ error: 'Google Sheets is not configured on this server.' }, 503)
  try {
    return json({ songs: await readSongs(config), fetchedAt: new Date().toISOString() })
  } catch (error) {
    return json({ error: (error as Error).message }, 502)
  }
}
