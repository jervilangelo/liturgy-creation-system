/*
 * ECCM Workspace
 * Copyright (c) 2026. All rights reserved.
 * Proprietary software intended for authorized internal use by ECC Manila. Unauthorized copying,
 * redistribution, scraping, automated data extraction, and commercial use are prohibited.
 */
import { authorize, json } from '../server/auth.js'
import { rateLimit } from '../server/rateLimit.js'
import { DirectoryError, parseDirectory } from '../shared/resources.js'

/**
 * GET /api/resources: the curated ministry resource directory. Signed-in planning account only.
 * The links come from RESOURCES_DIRECTORY on the server, so they are never in the repository
 * or the public JavaScript bundle; responses are never cached.
 */
export async function GET(request: Request): Promise<Response> {
  const limited = rateLimit(request, 'resources', 30)
  if (!limited.ok) return json({ error: 'Too many requests. Wait a moment and try again.' }, 429, { 'retry-after': String(limited.retryAfter) })
  const auth = await authorize(request)
  if (!auth.ok) return json({ error: auth.error }, auth.status)
  try {
    return json({ resources: parseDirectory(process.env.RESOURCES_DIRECTORY) })
  } catch (e) {
    if (e instanceof DirectoryError) {
      console.error('resources:', e.message)
      return json({ error: 'The resource directory is not available right now.' }, 503)
    }
    throw e
  }
}
