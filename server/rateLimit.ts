/**
 * Small fixed-window rate limiter, per client address and route. Instances on Vercel are
 * short-lived, so this caps bursts per instance; Supabase Auth limits sign-in attempts itself.
 */
import { securityObserve } from './monitor.js'

const windows = new Map<string, { count: number; reset: number }>()

export function rateLimit(request: Request, route: string, limit: number, windowMs = 60_000) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown'
  const key = `${route}:${ip}`
  const now = Date.now()
  const w = windows.get(key)
  if (!w || w.reset <= now) {
    if (windows.size > 5000) windows.clear()
    windows.set(key, { count: 1, reset: now + windowMs })
    return { ok: true as const }
  }
  w.count++
  if (w.count > limit) {
    // Recorded (durably) so repeated violations across instances can be seen; best effort.
    void securityObserve(request, { kind: 'rate-limited', category: 'protection', severity: 'low', status: 429, signal: 'limited', action: 'rate-limited', reason: `More than ${limit} requests a minute to ${route}` })
    return { ok: false as const, retryAfter: Math.ceil((w.reset - now) / 1000) }
  }
  return { ok: true as const }
}
