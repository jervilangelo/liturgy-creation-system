import type { ChordFile } from '../../shared/chords'
import { getAccessToken } from './auth'

const API = (import.meta.env.VITE_CHORDS_API_URL as string | undefined) || '/api/chords'

export class ChordApiError extends Error {
  readonly status: number
  readonly file?: ChordFile
  constructor(message: string, status: number, file?: ChordFile) {
    super(message)
    this.status = status
    this.file = file
  }
}

async function call<T>(query: string, init: RequestInit = {}, timeout = 30_000): Promise<T> {
  const token = await getAccessToken()
  const res = await fetch(API + query, {
    ...init,
    cache: 'no-store',
    headers: { ...init.headers, ...(token && { authorization: `Bearer ${token}` }) },
    signal: init.signal ?? AbortSignal.timeout(timeout),
  }).catch(() => {
    throw new ChordApiError('Google Drive could not be reached.', 0)
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new ChordApiError(body.error ?? `Chord library responded ${res.status}.`, res.status, body.file)
  }
  return (query.startsWith('?file=') ? res.blob() : res.json()) as Promise<T>
}

/** Every chord file in the Drive folder. Fresh skips the server's short cache. */
export const fetchChordFiles = (fresh = false) =>
  call<{ files: ChordFile[]; listedAt: string; folderId: string }>(fresh ? '?fresh=1' : '')

const blobs = new Map<string, Promise<Blob>>()

/** A file's bytes, kept for the session until the file changes in Drive. */
export function fetchChordBlob(file: Pick<ChordFile, 'id' | 'modifiedTime'>): Promise<Blob> {
  const key = file.id + ' ' + file.modifiedTime
  let hit = blobs.get(key)
  if (!hit) {
    hit = call<Blob>('?file=' + encodeURIComponent(file.id), {}, 90_000)
    hit.catch(() => blobs.delete(key))
    if (blobs.size >= 24) blobs.delete(blobs.keys().next().value!)
    blobs.set(key, hit)
  }
  return hit
}

function putChunk(session: string, blob: Blob, start: number, total: number, token: string | null, progress: (sent: number) => void) {
  return new Promise<{ next: number } | { file: ChordFile }>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', API)
    if (token) xhr.setRequestHeader('authorization', `Bearer ${token}`)
    xhr.setRequestHeader('x-upload-session', session)
    xhr.setRequestHeader('content-range', `bytes ${start}-${start + blob.size - 1}/${total}`)
    xhr.timeout = 120_000
    xhr.upload.onprogress = (e) => progress(e.loaded)
    xhr.onload = () => {
      let body: { error?: string; file?: ChordFile; next?: number } = {}
      try {
        body = JSON.parse(xhr.responseText)
      } catch {
        /* reported below */
      }
      if (xhr.status >= 200 && xhr.status < 300 && (body.file || typeof body.next === 'number'))
        resolve(body as { next: number } | { file: ChordFile })
      else reject(new ChordApiError(body.error ?? 'Upload could not be completed.', xhr.status))
    }
    xhr.onerror = xhr.ontimeout = () => reject(new ChordApiError('The connection dropped during the upload.', 0))
    xhr.send(blob)
  })
}

/**
 * Uploads a PDF to the chord folder under the song's SongList title, in chunks small enough
 * for the server, resuming from the byte Drive last confirmed. Replace updates that PDF in place.
 */
export async function uploadChordPdf(
  file: Blob,
  title: string,
  replace: string | null,
  onProgress: (fraction: number) => void,
): Promise<ChordFile> {
  const { session, chunk } = await call<{ session: string; chunk: number }>('', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title, size: file.size, replace }),
  })
  const token = await getAccessToken()
  let start = 0
  for (let failures = 0, rounds = 0; rounds < 60; rounds++) {
    const part = file.slice(start, Math.min(start + chunk, file.size))
    let result
    try {
      result = await putChunk(session, part, start, file.size, token, (sent) => onProgress((start + sent) / file.size))
      failures = 0
    } catch (error) {
      // Dropped connections retry twice; Drive keeps what it already received.
      if (!(error instanceof ChordApiError) || error.status !== 0 || ++failures > 2) throw error
      continue
    }
    if ('file' in result) {
      onProgress(1)
      return result.file
    }
    start = result.next
    onProgress(start / file.size)
  }
  throw new ChordApiError('Upload could not be completed.', 0)
}
