import { authorize, json } from '../server/auth.js'
import { readSongRows, sheetsConfig } from '../server/googleSheets.js'
import { rateLimit } from '../server/rateLimit.js'
import { tracked } from '../server/monitor.js'
import { createSuggestion, databaseLock, EDITABLE_STATUSES, listSuggestions, memoryLock, registerSongs, SuggestionError, updateSuggestion } from '../server/songSuggestions.js'
import { readRegisterInput, readSuggestionInput, STORED_STATUSES, type StoredStatus, type SuggestionInput } from '../shared/songSuggestions.js'

/**
 * Song Suggestion (signed-in planning account only):
 *   GET  /api/song-suggestions                 the Proposed New Songs records
 *   POST {action:'create', suggestion, distinct?}
 *   POST {action:'update', ref:{id,row,title}, patch}
 *   POST {action:'register', serviceDate, songs, ids?}   finalized CPP → official SongList
 */
export const GET = tracked({ operation: 'Song suggestions retrieval', source: 'Proposed New Songs (Google Sheets)', destination: 'Song Suggestion' }, handleGET)
export const POST = tracked({ operation: 'Song suggestion update', source: 'Song Suggestion', destination: 'Google Sheets' }, handlePOST)

const fallbackLock = memoryLock()
const manilaToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date())

async function guard(request: Request, bucket: string, limit: number) {
  const limited = rateLimit(request, bucket, limit)
  if (!limited.ok) return json({ error: 'Too many requests. Try again shortly.' }, 429, { 'retry-after': String(limited.retryAfter) })
  const auth = await authorize(request)
  if (!auth.ok) return json({ error: auth.error }, auth.status)
  return null
}

async function handleGET(request: Request): Promise<Response> {
  const denied = await guard(request, 'song-suggestions', 60)
  if (denied) return denied
  const config = sheetsConfig(request)
  if (!config) return json({ error: 'Google Sheets is not configured on this server.' }, 503)
  try {
    return json({ ...(await listSuggestions(config)), fetchedAt: new Date().toISOString() })
  } catch (error) {
    return json({ error: (error as Error).message }, 502)
  }
}

async function handlePOST(request: Request): Promise<Response> {
  const denied = await guard(request, 'song-suggestions-write', 20)
  if (denied) return denied
  const config = sheetsConfig(request)
  if (!config) return json({ error: 'Google Sheets is not configured on this server.' }, 503)
  if (Number(request.headers.get('content-length') ?? 0) > 16_384) return json({ error: 'Request too large.' }, 413)
  let body: Record<string, unknown>
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    return json({ error: 'Expected a JSON body.' }, 400)
  }
  try {
    const songTitles = async () => (await readSongRows(config)).rows.map((r) => r.title)
    if (body.action === 'create') {
      const input = readSuggestionInput(body.suggestion)
      if (typeof input === 'string') return json({ error: input }, 400)
      const full: SuggestionInput = { title: input.title ?? '', link: input.link ?? '', author: input.author ?? '', themes: input.themes ?? [], remarks: input.remarks ?? '', suggestedBy: input.suggestedBy ?? '' }
      return json({ suggestion: await createSuggestion(config, full, { today: manilaToday(), distinct: body.distinct === true, songTitles: await songTitles() }) })
    }
    if (body.action === 'update') {
      const ref = body.ref as { id?: unknown; row?: unknown; title?: unknown } | undefined
      if (!ref || (typeof ref.id !== 'string' && (typeof ref.row !== 'number' || typeof ref.title !== 'string'))) return json({ error: 'Name the suggestion to change.' }, 400)
      const patch = readSuggestionInput(body.patch, true)
      if (typeof patch === 'string') return json({ error: patch }, 400)
      const rawStatus = (body.patch as Record<string, unknown> | undefined)?.status
      let status: StoredStatus | undefined
      if (rawStatus !== undefined) {
        status = STORED_STATUSES.find((s) => s === rawStatus)
        if (!status || !EDITABLE_STATUSES.includes(status)) return json({ error: 'That status can’t be set here.' }, 400)
      }
      const r = { id: typeof ref.id === 'string' ? ref.id.slice(0, 40) : null, row: typeof ref.row === 'number' ? ref.row : undefined, title: typeof ref.title === 'string' ? ref.title.slice(0, 200) : undefined }
      return json({ suggestion: await updateSuggestion(config, r, { ...patch, ...(status ? { status } : {}) }, await songTitles()) })
    }
    if (body.action === 'register') {
      const input = readRegisterInput(body)
      if (typeof input === 'string') return json({ error: input }, 400)
      const ids: Record<string, string> = {}
      if (body.ids && typeof body.ids === 'object') for (const [k, v] of Object.entries(body.ids)) if (typeof v === 'string' && /^S-[A-Z0-9]{8}$/.test(v)) ids[k] = v
      const lock = databaseLock() ?? fallbackLock
      const results = await registerSongs(config, lock, input.serviceDate, input.songs, ids)
      const ok = results.every((r) => r.status !== 'failed' && r.status !== 'pending')
      return json({ results }, ok ? 200 : 502)
    }
    return json({ error: 'Unknown action.' }, 400)
  } catch (error) {
    if (error instanceof SuggestionError) return json({ error: error.message, ...error.extra }, error.status)
    return json({ error: (error as Error).message }, 502)
  }
}
