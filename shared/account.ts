/**
 * One shared planning account. People sign in with a username; Supabase Auth needs an
 * email, so the username maps to an address on a reserved, never-delivered domain.
 * No password lives in this repository. Used by the browser and by /api/login.
 */
export const ACCOUNT_EMAIL_DOMAIN = 'eccm-liturgy.invalid'

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase()
}

export function usernameToEmail(username: string): string {
  return `${normalizeUsername(username)}@${ACCOUNT_EMAIL_DOMAIN}`
}