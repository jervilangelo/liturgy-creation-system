import { LOGIN_MESSAGES, type LoginResponse, type LoginStatus } from '../../shared/loginPolicy'
import { supabase } from '../lib/supabase'

/** The signed-in session's access token, sent to the protected server endpoints. */
export async function getAccessToken(): Promise<string | null> {
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  return data.session?.access_token ?? null
}

export type SignInResult =
  | { ok: true }
  | { ok: false; kind: 'invalid' | 'lastTry' | 'missing' | 'unavailable'; message: string }
  /** `until` is in this device's clock, converted from the server's own times. */
  | { ok: false; kind: 'cooldown'; message: string; until: number }

const endpoint = () => `${import.meta.env.BASE_URL}api/login`
const local = (retryAt: string, serverNow: string) => Date.now() + (Date.parse(retryAt) - Date.parse(serverNow))

/**
 * Signs in the shared planning account through /api/login, which enforces the brute-force
 * protection on the server, then hands the session to Supabase in this browser.
 */
export async function signIn(username: string, password: string): Promise<SignInResult> {
  if (!supabase) return { ok: false, kind: 'unavailable', message: 'Sign-in is not available on this site.' }
  if (!username.trim() || !password) return { ok: false, kind: 'missing', message: LOGIN_MESSAGES.missing }
  const res = await fetch(endpoint(), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  }).catch(() => null)
  const body = (await res?.json().catch(() => null)) as LoginResponse | null
  if (!res || !body) return { ok: false, kind: 'unavailable', message: LOGIN_MESSAGES.unavailable }
  if (body.ok) {
    const { error } = await supabase.auth.setSession(body.session)
    return error ? { ok: false, kind: 'unavailable', message: LOGIN_MESSAGES.unavailable } : { ok: true }
  }
  if (body.code === 'cooldown') return { ok: false, kind: 'cooldown', message: body.error, until: local(body.retryAt, body.serverNow) }
  if (body.code === 'invalid') return { ok: false, kind: body.remaining === 1 ? 'lastTry' : 'invalid', message: body.error }
  return { ok: false, kind: body.code, message: body.error }
}

/** The cooldown the server is enforcing for this device and username, or null. */
export async function signInCooldown(username: string): Promise<number | null> {
  const res = await fetch(`${endpoint()}?u=${encodeURIComponent(username.trim())}`).catch(() => null)
  const body = (await res?.json().catch(() => null)) as LoginStatus | null
  if (!res?.ok || !body?.cooldown) return null
  const until = local(body.cooldown.retryAt, body.serverNow)
  return until > Date.now() ? until : null
}

/** Ends this device's session only; other devices stay signed in. */
export async function signOut(): Promise<void> {
  await supabase?.auth.signOut({ scope: 'local' })
}
