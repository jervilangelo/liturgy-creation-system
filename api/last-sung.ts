import { authorize, json } from '../server/auth.js'
import { readSongRows, sheetsConfig, writeLastSung } from '../server/googleSheets.js'
import { rateLimit } from '../server/rateLimit.js'
import { normalizeTitle, planLastSungUpdates, type LastSungResponse } from '../shared/songs.js'
import { tracked } from '../server/monitor.js'

const MAX_SONGS = 20
const MAX_TITLE = 200

function validate(body: unknown): { serviceDate: string; songs: string[] } | string {
  if (!body || typeof body !== 'object') return 'Expected a JSON body.'
  const { serviceDate, songs } = body as Record<string, unknown>
  if (typeof serviceDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(serviceDate)) return 'serviceDate must be YYYY-MM-DD.'
  const date = new Date(`${serviceDate}T00:00:00Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== serviceDate) return 'serviceDate is not a real date.'
  // A liturgy is planned at most a few months ahead; reject far-future dates that would block later updates.
  if (date.getTime() > Date.now() + 120 * 86_400_000) return 'serviceDate is too far in the future.'
  if (!Array.isArray(songs) || songs.length === 0 || songs.length > MAX_SONGS) return `songs must list 1–${MAX_SONGS} titles.`
  if (!songs.every((s) => typeof s === 'string' && s.trim() !== '' && s.length <= MAX_TITLE)) return 'Each song must be a non-empty title.'
  return { serviceDate, songs: songs as string[] }
}

/**
 * POST /api/last-sung — sets Last Sung to the service date for the liturgy's songs.
 * Authenticated; touches only the Last Sung column; matches rows by title on every
 * request; never moves a date backwards; verifies the write by reading it back.
 */
/** Recorded for the Admin Console's Synchronization Activity. */
export const POST = tracked({ operation: 'Last Sung update', source: 'Liturgy Planning', destination: 'SongList (Google Sheets)' }, handlePOST)

async function handlePOST(request: Request): Promise<Response> {
  const limited = rateLimit(request, 'last-sung', 10)
  if (!limited.ok) return json({ error: 'Too many requests. Try again shortly.' }, 429, { 'retry-after': String(limited.retryAfter) })
  const auth = await authorize(request)
  if (!auth.ok) return json({ error: auth.error }, auth.status)
  const config = sheetsConfig(request)
  if (!config) return json({ error: 'Google Sheets is not configured on this server.' }, 503)
  if (Number(request.headers.get('content-length') ?? 0) > 16_384) return json({ error: 'Request too large.' }, 413)

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return json({ error: 'Expected a JSON body.' }, 400)
  }
  const input = validate(body)
  if (typeof input === 'string') return json({ error: input }, 400)

  try {
    const { rows, layout } = await readSongRows(config)
    const plan = planLastSungUpdates(rows, input.songs, input.serviceDate)
    if (plan.updates.length > 0) await writeLastSung(config, layout, plan.updates)

    // Read back: each updated row must still hold the same title and the new date.
    const after = await readSongRows(config)
    const byRow = new Map(after.rows.map((r) => [r.row, r]))
    const verified = plan.updates.every((u) => {
      const r = byRow.get(u.row)
      return !!r && normalizeTitle(r.title) === normalizeTitle(u.title) && r.lastSung === u.to
    })

    const result: LastSungResponse = {
      verified,
      updated: plan.updates.map((u) => u.title),
      unchanged: plan.unchanged.map((u) => u.title),
      notFound: plan.notFound,
      ambiguous: plan.ambiguous,
    }
    return json(result, verified ? 200 : 502)
  } catch (error) {
    return json({ error: (error as Error).message }, 502)
  }
}
