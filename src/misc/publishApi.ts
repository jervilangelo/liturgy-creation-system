import type { Destination, PublishSource } from '../../shared/publishing'
import { getAccessToken } from '../services/auth'

const API = '/api/publish'

export class PublishError extends Error {
  readonly status: number
  readonly code?: string
  constructor(message: string, status: number, code?: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function call<T>(init: RequestInit & { query?: string } = {}, timeout = 60_000): Promise<T> {
  const token = await getAccessToken()
  const res = await fetch(API + (init.query ?? ''), {
    ...init,
    cache: 'no-store',
    headers: { ...init.headers, ...(token && { authorization: `Bearer ${token}` }) },
    signal: AbortSignal.timeout(timeout),
  }).catch(() => {
    throw new PublishError('The connection dropped. Check it and retry.', 0)
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new PublishError(body.error ?? `Publishing responded ${res.status}.`, res.status, body.code)
  return body as T
}

export interface TargetStatus {
  ok: boolean
  error?: string
  url?: string
  name?: string
  mimeType?: string
  modifiedTime?: string
  size?: number | null
}

/** Each destination's Google Drive file as the server sees it (no file is changed). */
export const fetchTargets = () => call<Record<Destination, TargetStatus>>({}, 30_000)

export interface PublishRequest {
  destination: Destination
  serviceDate: string
  source: PublishSource
  bulletinType: string
  liturgyVersion: number
  file: { blob: Blob; name: string; size: number; sha256: string; pageCount?: number }
}

export interface Published {
  id: string
  revisionId?: string
  modifiedTime?: string
  sharingUnchanged: boolean
  completedAt: string
}

/**
 * Replaces one destination's Google Drive content: the server opens the update on its configured
 * file, the bytes follow in chunks under Vercel's request limit, and the last chunk returns only
 * after Drive has confirmed and the server has verified the new content.
 */
export async function publish(req: PublishRequest, progress: (fraction: number) => void): Promise<Published> {
  const { id, chunk } = await call<{ id: string; chunk: number }>({
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      destination: req.destination,
      serviceDate: req.serviceDate,
      source: req.source,
      bulletinType: req.bulletinType,
      liturgyVersion: req.liturgyVersion,
      fileName: req.file.name,
      size: req.file.size,
      sha256: req.file.sha256,
      pageCount: req.file.pageCount ?? null,
    }),
  })
  const total = req.file.size
  let start = 0
  try {
    for (;;) {
      const end = Math.min(start + chunk, total) - 1
      const result = await call<{ next?: number; published?: Published }>(
        {
          method: 'PUT',
          headers: { 'x-publication': id, 'content-range': `bytes ${start}-${end}/${total}` },
          body: req.file.blob.slice(start, end + 1),
        },
        120_000,
      )
      if (result.published) {
        progress(1)
        return result.published
      }
      start = result.next ?? end + 1
      progress(start / total)
    }
  } catch (error) {
    void call({ method: 'DELETE', query: '?id=' + id }).catch(() => {})
    throw error
  }
}
