/**
 * Sign-in protection policy: one place for every number. The server passes it to the database
 * functions, which enforce it, so changing a value here changes the enforced behavior.
 */
export const LOGIN_POLICY = {
  /** Consecutive failures (per client and account) before the first cooldown. */
  threshold: 3,
  /** First cooldown, in seconds; each further failure doubles it. */
  baseSeconds: 30,
  /** Longest cooldown, in seconds. */
  capSeconds: 60 * 60,
  /** A failure record is forgotten after this long without another failure. */
  inactivitySeconds: 24 * 60 * 60,
  /** Failures from one client across all usernames before its own cooldown ladder starts. */
  clientThreshold: 10,
  /** Account-wide brake against distributed guessing: failures within the window... */
  accountWindowSeconds: 15 * 60,
  /** ...after which only clients that have signed in before may keep trying... */
  accountLimit: 50,
  /** ...and others wait this long between attempts. */
  accountRetrySeconds: 60,
  /** A client that signed in successfully stays "known" this long. */
  knownClientSeconds: 30 * 24 * 60 * 60,
  /** Security events are kept this long. */
  eventRetentionSeconds: 30 * 24 * 60 * 60,
} as const

export type LoginPolicy = typeof LOGIN_POLICY

/** Cooldown after the given number of consecutive failures (0 when none applies). */
export function cooldownSeconds(failures: number, policy: Pick<LoginPolicy, 'threshold' | 'baseSeconds' | 'capSeconds'> = LOGIN_POLICY): number {
  if (failures < policy.threshold) return 0
  return Math.min(policy.capSeconds, policy.baseSeconds * 2 ** (failures - policy.threshold))
}

/** "00:29", "15:42", or "01:00:00" from an hour up. */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds))
  const two = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h > 0 ? `${two(h)}:${two(m)}:${two(s % 60)}` : `${two(m)}:${two(s % 60)}`
}

/** The messages people see; the same for an unknown username and a wrong password. */
export const LOGIN_MESSAGES = {
  invalid: 'Incorrect username or password. Please try again.',
  lastTry: 'Incorrect username or password. One attempt remaining before a temporary security restriction.',
  cooldown: 'Too many unsuccessful login attempts. For security purposes, please wait before trying again.',
  unavailable: 'Sign-in is temporarily unavailable. Check the connection and try again in a moment.',
  missing: 'Enter the username and password.',
} as const

/** What /api/login answers. Session fields are passed straight to supabase.auth.setSession. */
export type LoginResponse =
  | { ok: true; session: { access_token: string; refresh_token: string } }
  | { ok: false; code: 'invalid'; error: string; remaining: number }
  | { ok: false; code: 'cooldown'; error: string; retryAt: string; serverNow: string }
  | { ok: false; code: 'unavailable' | 'missing'; error: string }

export type LoginStatus = { cooldown: { retryAt: string } | null; serverNow: string }
