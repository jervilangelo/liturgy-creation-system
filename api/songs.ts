import { authorize, json } from '../server/auth'
import { readSongs, sheetsConfig } from '../server/googleSheets'

/** GET /api/songs — the live SongList with direct Lyrics / Chords links. */
export async function GET(request: Request): Promise<Response> {
  const auth = authorize(request)
  if (!auth.ok) return json({ error: auth.error }, auth.status)
  const config = sheetsConfig()
  if (!config) return json({ error: 'Google Sheets is not configured on this server yet.' }, 503)
  try {
    return json({ songs: await readSongs(config), fetchedAt: new Date().toISOString() })
  } catch (error) {
    return json({ error: (error as Error).message }, 502)
  }
}
