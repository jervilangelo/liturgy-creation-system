/**
 * One shared planning account. People sign in with a username; Supabase Auth needs an
 * email, so the username maps to an address on a reserved, never-delivered domain.
 * No password lives in this repository.
 */
export const ACCOUNT_EMAIL_DOMAIN = 'eccm-liturgy.invalid'

export function usernameToEmail(username: string): string {
  return `${username.trim().toLowerCase()}@${ACCOUNT_EMAIL_DOMAIN}`
}
