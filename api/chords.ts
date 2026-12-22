import { COMMUNION_SONG, displaySongTitle, normalizeTitle } from '../shared/songs.js'
import { MAX_CHORD_PDF, isDriveId } from '../shared/chords.js'
import { authorize, json } from '../server/auth.js'
import { rateLimit } from '../server/rateLimit.js'
import { readSongs, sheetsConfig } from '../server/googleSheets.js'
import { tracked } from '../server/monitor.js'
import {
  DriveError,
  DuplicateChordError,
  chordFiles,
  driveConfig,
  isUploadSession,
  openChordFile,
  sendChordChunk,
  startChordUpload,
} from '../server/googleDrive.js'

/**
 * Chord library in the shared Google Drive folder. Signed-in planning account only.
 *   GET  /api/chords            every chord file (?fresh=1 skips the 30 s server cache)
 *   GET  /api/chords?file=ID    one file's bytes, streamed, only if it is in the folder
 *   POST /api/chords            { title, size, replace? } → a resumable upload session
 *   PUT  /api/chords            one chunk (x-upload-session, content-range) of that upload
 */
export const CHUNK = 4 * 1024 * 1024

async function guard(request: Request, route: string, limit: number) {
  const limited = rateLimit(request, 'chords-' + route, limit)
  if (!limited.ok) return json({ error: 'Too many requests. Retry shortly.' }, 429, { 'retry-after': String(limited.retryAfter) })
  const auth = await authorize(request)
  if (!auth.ok) return json({ error: auth.error }, auth.status)
  return null
}

function failure(error: unknown): Response {
  if (error instanceof DuplicateChordError) return json({ error: error.message, file: error.file }, 409)
  if (!(error instanceof DriveError)) return json({ error: 'Google Drive could not be reached.' }, 502)
  const { status, reason } = error
  if (reason === 'storageQuotaExceeded')
    return json({ error: 'Uploads need the chord folder owner’s Google authorization. Ask an administrator to finish the Drive setup.' }, 503)
  if (status === 401) return json({ error: 'Google Drive authorization expired. Ask an administrator to reconnect it.' }, 503)
  if (reason === 'notInFolder') return json({ error: 'This file is no longer in the chord folder.' }, 404)
  if (reason === 'notPdf') return json({ error: 'Only PDF chord sheets can be uploaded or replaced.' }, 415)
  if (reason === 'tooLarge') return json({ error: 'This file is too large to open here. Open it in Google Drive.' }, 413)
  if (status === 429 || reason === 'userRateLimitExceeded' || reason === 'rateLimitExceeded')
    return json({ error: 'Google Drive is busy. Retry in a minute.' }, 429)
  if (status === 403 || status === 404) return json({ error: 'Check that the chord folder is shared with the app.' }, 503)
  if (status === 507) return json({ error: 'The chord folder is too large to read at once.' }, 502)
  return json({ error: 'Google Drive did not respond as expected.' }, 502)
}

const unconfigured = () => json({ error: 'Google Drive is not configured on this server.' }, 503)

export async function GET(request: Request): Promise<Response> {
  const id = new URL(request.url).searchParams.get('file')
  const refused = await guard(request, id ? 'file' : 'list', id ? 120 : 30)
  if (refused) return refused
  const drive = driveConfig(request)
  if (!drive) return unconfigured()
  try {
    if (id === null) {
      const fresh = new URL(request.url).searchParams.get('fresh') === '1'
      const { files, at } = await chordFiles(drive, fresh)
      return json({ files, listedAt: new Date(at).toISOString(), folderId: drive.folderId })
    }
    if (!isDriveId(id)) return json({ error: 'Invalid file.' }, 400)
    const { file, body } = await openChordFile(drive, id)
    // Streamed, so sheets above the 4.5 MB function response limit still load.
    return new Response(body, {
      headers: {
        'content-type': file.mimeType,
        'cache-control': 'private, no-store',
        'content-disposition': 'inline',
        'x-content-type-options': 'nosniff',
        ...(file.size !== null && { 'content-length': String(file.size) }),
      },
    })
  } catch (error) {
    return failure(error)
  }
}

/** Recorded for the Admin Console's Synchronization Activity. */
export const POST = tracked({ operation: 'Chord upload', source: 'Worship Planning', destination: 'Chords folder (Google Drive)' }, handlePOST)

async function handlePOST(request: Request): Promise<Response> {
  const refused = await guard(request, 'upload', 10)
  if (refused) return refused
  const invalid = () => json({ error: 'Invalid upload.' }, 400)
  const text = await request.text()
  if (text.length > 1024) return invalid()
  let title: string, size: number, replace: string | null
  try {
    const input = JSON.parse(text)
    title = input.title
    size = input.size
    replace = input.replace ?? null
    if (typeof title !== 'string' || !title.trim() || title.length > 300) return invalid()
    if (!Number.isSafeInteger(size) || size < 5 || size > MAX_CHORD_PDF) return json({ error: 'Choose a PDF up to 15 MB.' }, 413)
    if (replace !== null && !isDriveId(replace)) return invalid()
  } catch {
    return invalid()
  }
  // A SongList song is named by its SongList title; a new CPP song keeps the title as typed.
  const sheets = sheetsConfig(request)
  if (!sheets) return json({ error: 'SongList is not configured on this server.' }, 503)
  let name: string
  try {
    const key = normalizeTitle(title)
    const official = (await readSongs(sheets)).find((s) => normalizeTitle(s.title) === key)?.title ?? (key === normalizeTitle(COMMUNION_SONG) ? COMMUNION_SONG : null)
    name = official ? displaySongTitle(official) : title.trim()
  } catch {
    return json({ error: 'Could not check the SongList. Retry shortly.' }, 502)
  }
  const drive = driveConfig(request)
  if (!drive) return unconfigured()
  try {
    const session = await startChordUpload(drive, { title: name, size, replace })
    return json({ session, chunk: CHUNK })
  } catch (error) {
    return failure(error)
  }
}

export async function PUT(request: Request): Promise<Response> {
  const refused = await guard(request, 'chunk', 60)
  if (refused) return refused
  const session = request.headers.get('x-upload-session') ?? ''
  const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(request.headers.get('content-range') ?? '')
  if (!isUploadSession(session) || !range) return json({ error: 'Invalid upload.' }, 400)
  const [start, end, total] = range.slice(1).map(Number)
  const length = end - start + 1
  // Every chunk but the last must be a multiple of 256 KiB; all fit the request size limit.
  if (start > end || total > MAX_CHORD_PDF || end >= total || length > CHUNK || (end + 1 < total && length % (256 * 1024)))
    return json({ error: 'Invalid upload.' }, 400)
  const body = await request.arrayBuffer()
  if (body.byteLength !== length) return json({ error: 'Invalid upload.' }, 400)
  const drive = driveConfig(request)
  if (!drive) return unconfigured()
  try {
    return json(await sendChordChunk(drive, session, { start, end, total }, body))
  } catch (error) {
    return failure(error)
  }
}
