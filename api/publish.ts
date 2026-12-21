import { authorize, json } from '../server/auth.js'
import { rateLimit } from '../server/rateLimit.js'
import { DriveError, driveConfig, type DriveConfig } from '../server/googleDrive.js'
import {
  DbError,
  db,
  inspectTarget,
  manilaToday,
  sendChunk,
  startReplace,
  targetId,
  targetProblem,
  verifyReplacement,
} from '../server/bulletinPublishing.js'
import { DESTINATIONS, PUBLISH_CHUNK, driveViewUrl, hasSignature, isDestination, isSha256, type Destination } from '../shared/publishing.js'

/**
 * Bulletin publishing to the two permanent Google Drive files. Signed-in planning account only.
 *   GET    /api/publish          each destination's file: configured, type, editable, last modified
 *   POST   /api/publish          start replacing one destination's content → { id, chunk }
 *   PUT    /api/publish          one chunk (x-publication, content-range); the last one is verified
 *   DELETE /api/publish?id=ID    abandon a publication that has not finished
 */
const STALE_MS = 20 * 60_000

interface Publication {
  id: string
  destination: Destination
  status: 'publishing' | 'published' | 'failed'
  mime_type: string
  file_size: number
  content_sha256: string
  drive_file_id: string
  upload_session: string | null
  permission_ids: string[] | null
}

async function guard(request: Request, route: string, limit: number) {
  const limited = rateLimit(request, 'publish-' + route, limit)
  if (!limited.ok) return json({ error: 'Too many requests. Retry shortly.' }, 429, { 'retry-after': String(limited.retryAfter) })
  const auth = await authorize(request)
  if (!auth.ok) return json({ error: auth.error }, auth.status)
  return null
}

const DRIVE_UNSET = 'Google Drive is not configured on this server.'
function failure(error: unknown): Response {
  if (error instanceof DbError) {
    if (error.code === 'PGRST205' || error.code === '42P01') return json({ error: 'Publishing history is not set up in the database yet.' }, 503)
    if (error.code === '23505') return json({ error: 'This bulletin is already being published. Wait for it to finish.', code: 'busy' }, 409)
    return json({ error: 'The database did not respond as expected.' }, 502)
  }
  if (!(error instanceof DriveError)) return json({ error: 'Google Drive could not be reached. Check the connection and retry.' }, 502)
  const { status, reason } = error
  if (status === 401) return json({ error: 'Google Drive authorization failed. Ask an administrator to check the Drive setup.' }, 503)
  if (status === 403 || status === 404) return json({ error: 'The app cannot edit this bulletin file. Check that it is still shared with the app as Editor.' }, 503)
  if (status === 429 || reason === 'userRateLimitExceeded' || reason === 'rateLimitExceeded') return json({ error: 'Google Drive is busy. Retry in a minute.' }, 429)
  return json({ error: 'Google Drive did not respond as expected. Retry shortly.' }, 502)
}

const PROBLEMS: Record<string, string> = {
  trashed: 'The bulletin file is in the Google Drive trash. Restore it first.',
  wrongType: 'The bulletin file in Google Drive is not the expected type, so it was left untouched.',
  readOnly: 'The app can view but not edit this bulletin file. Share it with the app as Editor.',
}

export async function GET(request: Request): Promise<Response> {
  const refused = await guard(request, 'status', 30)
  if (refused) return refused
  const drive = driveConfig(request)
  const out: Record<string, unknown> = {}
  for (const destination of ['website', 'digital'] as const) {
    const id = targetId(destination)
    if (!id) {
      out[destination] = { ok: false, error: `${DESTINATIONS[destination].env} is not set on this server.` }
      continue
    }
    if (!drive) {
      out[destination] = { ok: false, error: DRIVE_UNSET, url: driveViewUrl(id) }
      continue
    }
    try {
      const file = await inspectTarget(drive, id)
      const problem = targetProblem(file, destination)
      out[destination] = {
        ok: !problem,
        error: problem ? PROBLEMS[problem] : undefined,
        url: driveViewUrl(id),
        name: file.name,
        mimeType: file.mimeType,
        modifiedTime: file.modifiedTime,
        size: file.size ? Number(file.size) : null,
      }
    } catch (error) {
      const body = (await failure(error).json()) as { error: string }
      out[destination] = { ok: false, error: body.error, url: driveViewUrl(id) }
    }
  }
  return json(out)
}

const sunday = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso) && new Date(iso + 'T00:00:00Z').getUTCDay() === 0

export async function POST(request: Request): Promise<Response> {
  const refused = await guard(request, 'start', 12)
  if (refused) return refused
  const invalid = (error = 'Invalid publication.') => json({ error }, 400)
  const text = await request.text()
  if (text.length > 2048) return invalid()
  let input: Record<string, unknown>
  try {
    input = JSON.parse(text)
  } catch {
    return invalid()
  }
  const { destination, serviceDate, source, fileName, size, sha256, pageCount, liturgyVersion, bulletinType } = input
  if (!isDestination(destination) || typeof serviceDate !== 'string' || !sunday(serviceDate)) return invalid()
  if (source !== 'generated' && source !== 'manual') return invalid()
  if (source === 'generated' && destination === 'digital') return invalid('The Digital QR Bulletin is published from an uploaded PDF only.')
  if (!isSha256(sha256) || !Number.isSafeInteger(liturgyVersion)) return invalid()
  const spec = DESTINATIONS[destination]
  if (!Number.isSafeInteger(size) || (size as number) < 16 || (size as number) > spec.maxBytes)
    return json({ error: `Choose a file up to ${spec.maxBytes / 1024 / 1024} MB.` }, 413)
  if (pageCount !== undefined && pageCount !== null && (!Number.isSafeInteger(pageCount) || (pageCount as number) < 1 || (pageCount as number) > 500)) return invalid()
  const name = typeof fileName === 'string' ? fileName.slice(0, 255) : null
  const type = typeof bulletinType === 'string' ? bulletinType.slice(0, 40) : 'Ordinary Sunday'

  const id = targetId(destination)
  if (!id) return json({ error: `${spec.env} is not set on this server.` }, 503)
  const drive = driveConfig(request)
  if (!drive) return json({ error: DRIVE_UNSET }, 503)
  const q = db(request)
  let publicationId: string | null = null
  try {
    // The service must still be upcoming, saved, unchanged since the file was prepared, and not
    // older than a bulletin already published (a stale tab cannot roll the public file back).
    if (serviceDate < manilaToday()) return json({ error: 'This Sunday has passed. Reopen the module to pick up the upcoming service.', code: 'stale' }, 409)
    const [liturgy] = await q<{ version: number; template_id: string }[]>(`liturgies?service_date=eq.${serviceDate}&select=version,template_id`)
    if (!liturgy) return json({ error: 'No liturgy is saved for this Sunday.', code: 'noLiturgy' }, 409)
    if (liturgy.version !== liturgyVersion)
      return json({ error: 'The liturgy changed after this file was prepared. Review the bulletin and publish again.', code: 'liturgyChanged' }, 409)
    const [draft] = await q<{ status: string }[]>(`liturgy_drafts?service_date=eq.${serviceDate}&select=status`)
    const locked = !draft || draft.status === 'finalized'
    if (source === 'generated' && !locked)
      return json({ error: 'The liturgy was reopened. Lock it again to publish the generated cover.', code: 'unlocked' }, 409)
    const newer = await q<{ id: string }[]>(
      `bulletin_publications?destination=eq.${destination}&status=eq.published&service_date=gt.${serviceDate}&select=id&limit=1`,
    )
    if (newer.length) return json({ error: 'A later Sunday’s bulletin is already published here.', code: 'stale' }, 409)

    // An attempt abandoned mid-way (closed tab) stops blocking after a while.
    await q(`bulletin_publications?destination=eq.${destination}&status=eq.publishing&started_at=lt.${new Date(Date.now() - STALE_MS).toISOString()}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'failed', error: 'Stopped before finishing.', completed_at: new Date().toISOString(), upload_session: null }),
    })

    const target = await inspectTarget(drive, id)
    const problem = targetProblem(target, destination)
    if (problem) return json({ error: PROBLEMS[problem] }, 409)

    const auth = await authorize(request)
    const [row] = await q<Publication[]>('bulletin_publications', {
      method: 'POST',
      headers: { prefer: 'return=representation' },
      body: JSON.stringify({
        destination,
        service_date: serviceDate,
        bulletin_type: type,
        source,
        mime_type: spec.mime,
        file_name: name,
        file_size: size,
        page_count: pageCount ?? null,
        content_sha256: sha256,
        liturgy_version: liturgyVersion,
        liturgy_locked: locked,
        drive_file_id: id,
        permission_ids: target.permissionIds ?? null,
        published_by: auth.ok ? auth.email : null,
      }),
    })
    publicationId = row.id
    const session = await startReplace(drive, id, spec.mime, size as number)
    await q(`bulletin_publications?id=eq.${row.id}`, { method: 'PATCH', body: JSON.stringify({ upload_session: session }) })
    return json({ id: row.id, chunk: PUBLISH_CHUNK, target: { name: target.name } })
  } catch (error) {
    if (publicationId) await markFailed(q, publicationId, 'Google Drive refused the update.').catch(() => {})
    return failure(error)
  }
}

const markFailed = (q: ReturnType<typeof db>, id: string, message: string) =>
  q(`bulletin_publications?id=eq.${id}&status=eq.publishing`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'failed', error: message.slice(0, 500), completed_at: new Date().toISOString(), upload_session: null }),
  })

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export async function PUT(request: Request): Promise<Response> {
  const refused = await guard(request, 'chunk', 90)
  if (refused) return refused
  const pid = request.headers.get('x-publication') ?? ''
  const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(request.headers.get('content-range') ?? '')
  if (!UUID.test(pid) || !range) return json({ error: 'Invalid upload.' }, 400)
  const [start, end, total] = range.slice(1).map(Number)
  const length = end - start + 1
  if (start > end || end >= total || length > PUBLISH_CHUNK || (end + 1 < total && length % (256 * 1024))) return json({ error: 'Invalid upload.' }, 400)
  const body = await request.arrayBuffer()
  if (body.byteLength !== length) return json({ error: 'Invalid upload.' }, 400)

  const drive: DriveConfig | null = driveConfig(request)
  if (!drive) return json({ error: DRIVE_UNSET }, 503)
  const q = db(request)
  try {
    const [row] = await q<Publication[]>(`bulletin_publications?id=eq.${pid}&select=*`)
    if (!row || row.status !== 'publishing' || !row.upload_session) return json({ error: 'This publication is no longer in progress. Start it again.', code: 'notActive' }, 409)
    // The configured target is checked again: a changed variable never redirects an upload.
    if (row.drive_file_id !== targetId(row.destination) || total !== Number(row.file_size)) {
      await markFailed(q, row.id, 'The upload did not match its publication.')
      return json({ error: 'Invalid upload.' }, 400)
    }
    if (start === 0 && !hasSignature(row.mime_type as 'image/png', new Uint8Array(body, 0, Math.min(1024, body.byteLength)))) {
      await markFailed(q, row.id, 'The file is not a valid ' + (row.mime_type === 'image/png' ? 'PNG.' : 'PDF.'))
      return json({ error: `This file is not a valid ${row.mime_type === 'image/png' ? 'PNG image' : 'PDF'}.` }, 415)
    }
    const result = await sendChunk(drive, row.upload_session, { start, end, total }, body)
    if ('next' in result) return json(result)

    const check = await verifyReplacement(drive, {
      id: row.drive_file_id,
      mime: row.mime_type,
      sha256: row.content_sha256,
      size: Number(row.file_size),
      permissionIds: row.permission_ids,
    })
    if (!check.ok) {
      await markFailed(q, row.id, check.problem ?? 'Verification failed.')
      return json({ error: check.problem ?? 'Google Drive did not confirm the update.' }, 502)
    }
    const completedAt = new Date().toISOString()
    await q(`bulletin_publications?id=eq.${row.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status: 'published',
        completed_at: completedAt,
        drive_revision_id: check.revisionId ?? null,
        drive_modified_at: check.modifiedTime ?? null,
        upload_session: null,
        error: check.sharingUnchanged ? null : 'Sharing differs from before the update; check it in Google Drive.',
      }),
    })
    return json({ published: { id: row.id, revisionId: check.revisionId, modifiedTime: check.modifiedTime, sharingUnchanged: check.sharingUnchanged, completedAt } })
  } catch (error) {
    await markFailed(q, pid, error instanceof DriveError ? `Google Drive error ${error.status}.` : 'Upload interrupted.').catch(() => {})
    return failure(error)
  }
}

export async function DELETE(request: Request): Promise<Response> {
  const refused = await guard(request, 'cancel', 30)
  if (refused) return refused
  const pid = new URL(request.url).searchParams.get('id') ?? ''
  if (!UUID.test(pid)) return json({ error: 'Invalid publication.' }, 400)
  try {
    await markFailed(db(request), pid, 'Cancelled before finishing.')
    return json({ ok: true })
  } catch (error) {
    return failure(error)
  }
}
