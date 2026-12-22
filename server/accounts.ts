/*
 * ECCM Workspace
 * Copyright (c) 2026. All rights reserved.
 * Proprietary software intended for authorized internal use by ECC Manila. Unauthorized copying,
 * redistribution, scraping, automated data extraction, and commercial use are prohibited.
 */
import { createHmac, timingSafeEqual } from 'node:crypto'
import { normalizeUsername, usernameToEmail } from '../shared/account.js'
import type { GuardConfig } from './loginGuard.js'

/**
 * Login account management for the Admin Console. Everything here runs on the server with the
 * secret key; passwords pass through once to Supabase Auth (which hashes them) and are never stored,
 * logged or returned. Only accounts in the registry (workspace_accounts / workspace_admins) can be
 * managed, so no other Auth user can be touched from the console.
 */
export type AccountKind = 'workspace' | 'admin'
export interface Account {
  id: string
  email: string
  username: string | null
  kind: AccountKind
  active: boolean
  createdAt: string | null
  lastSignIn: string | null
  shared: boolean
}
export class AccountError extends Error {
  readonly status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

export const SHARED_EMAIL = 'eccmplanning@eccm-liturgy.invalid'
const DOMAIN = '@eccm-liturgy.invalid'
const REAUTH_MS = 10 * 60_000

function headers(config: GuardConfig): Record<string, string> {
  const h: Record<string, string> = { apikey: config.secretKey, 'content-type': 'application/json' }
  // As in loginGuard: legacy JWT service keys also go in Authorization; sb_secret_ keys don't.
  if (config.secretKey.startsWith('eyJ')) h.authorization = `Bearer ${config.secretKey}`
  return h
}
async function call<T>(config: GuardConfig, path: string, init: RequestInit = {}): Promise<{ status: number; body: T | null }> {
  const res = await fetch(`${config.url}${path}`, { ...init, headers: { ...headers(config), ...(init.headers as Record<string, string>) }, signal: AbortSignal.timeout(10_000) }).catch(() => null)
  if (!res) throw new AccountError('Supabase could not be reached. Try again.', 503)
  return { status: res.status, body: (await res.json().catch(() => null)) as T | null }
}
async function rpc<T>(config: GuardConfig, name: string, args: Record<string, unknown>): Promise<T> {
  const r = await call<T & { message?: string }>(config, `/rest/v1/rpc/${name}`, { method: 'POST', body: JSON.stringify(args) })
  if (r.status >= 300) throw new AccountError((r.body as { message?: string } | null)?.message ?? 'The account registry could not be updated.', r.status === 403 || r.status === 401 ? 503 : 409)
  return r.body as T
}

interface Registry { workspace: { id: string; email: string; active: boolean }[]; admins: { id: string; label: string; active: boolean }[] }
interface AuthUser { id: string; email?: string; created_at?: string; last_sign_in_at?: string | null }

export async function listAccounts(config: GuardConfig): Promise<Account[]> {
  const [registry, users] = await Promise.all([
    rpc<Registry>(config, 'account_registry', {}),
    call<{ users?: AuthUser[] }>(config, '/auth/v1/admin/users?page=1&per_page=1000'),
  ])
  if (users.status >= 300) throw new AccountError('The account list could not be read from Supabase Auth.', 502)
  const byId = new Map((users.body?.users ?? []).map((u) => [u.id, u]))
  const out: Account[] = []
  const add = (id: string, email: string, kind: AccountKind, active: boolean) => {
    const u = byId.get(id)
    const mail = (u?.email ?? email).toLowerCase()
    out.push({ id, email: mail, username: mail.endsWith(DOMAIN) ? mail.slice(0, -DOMAIN.length) : null, kind, active, createdAt: u?.created_at ?? null, lastSignIn: u?.last_sign_in_at ?? null, shared: mail === SHARED_EMAIL })
  }
  for (const a of registry.admins) add(a.id, a.label, 'admin', a.active)
  for (const w of registry.workspace) add(w.id, w.email, 'workspace', w.active)
  return out.sort((a, b) => Number(b.shared) - Number(a.shared) || a.kind.localeCompare(b.kind) || a.email.localeCompare(b.email))
}

/** Same rules the console shows: 12+ characters (14+ for administrators), letters and digits, not the username. */
export function passwordProblem(password: string, kind: AccountKind, identifier: string): string | null {
  const min = kind === 'admin' ? 14 : 12
  if (typeof password !== 'string' || password.length < min) return `Use at least ${min} characters.`
  if (password.length > 128) return 'Use at most 128 characters.'
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) return 'Use letters and numbers.'
  const id = identifier.toLowerCase().split('@')[0]
  if (id.length >= 3 && password.toLowerCase().includes(id)) return 'The password must not contain the username.'
  return null
}

export function loginEmail(identifier: string, kind: AccountKind): string {
  const raw = identifier.trim().toLowerCase()
  if (kind === 'admin') {
    if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/.test(raw)) throw new AccountError('Enter the administrator’s email address.')
    if (raw.endsWith(DOMAIN)) throw new AccountError('Administrators sign in with a real email address.')
    return raw
  }
  const user = normalizeUsername(raw)
  if (!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(user)) throw new AccountError('Use 3–40 letters, numbers, dots, dashes or underscores for the username.')
  return usernameToEmail(user)
}

async function registryEntry(config: GuardConfig, id: string): Promise<Account> {
  const account = (await listAccounts(config)).find((a) => a.id === id)
  if (!account) throw new AccountError('That account is not managed from the console.', 404)
  return account
}

export async function createAccount(config: GuardConfig, input: { identifier: string; kind: AccountKind; password: string; active: boolean }, by: string): Promise<Account> {
  const email = loginEmail(input.identifier, input.kind)
  const problem = passwordProblem(input.password, input.kind, email)
  if (problem) throw new AccountError(problem)
  const created = await call<AuthUser & { msg?: string; error_code?: string; code?: string }>(config, '/auth/v1/admin/users', {
    method: 'POST',
    body: JSON.stringify({ email, password: input.password, email_confirm: true }),
  })
  if (created.status === 422 || created.body?.error_code === 'email_exists') throw new AccountError('An account with that username or email already exists.', 409)
  if (created.status >= 300 || !created.body?.id) throw new AccountError('Supabase Auth did not create the account.', 502)
  await rpc(config, 'account_upsert', { p_user: created.body.id, p_email: email, p_kind: input.kind, p_active: input.active, p_by: by })
  if (!input.active) await ban(config, created.body.id, true)
  return registryEntry(config, created.body.id)
}

async function ban(config: GuardConfig, id: string, on: boolean) {
  const r = await call(config, `/auth/v1/admin/users/${id}`, { method: 'PUT', body: JSON.stringify({ ban_duration: on ? '876000h' : 'none' }) })
  if (r.status >= 300) throw new AccountError('Supabase Auth did not update the account status.', 502)
}

export async function setPassword(config: GuardConfig, id: string, password: string, revoke: boolean): Promise<Account> {
  const account = await registryEntry(config, id)
  const problem = passwordProblem(password, account.kind, account.email)
  if (problem) throw new AccountError(problem)
  const r = await call(config, `/auth/v1/admin/users/${id}`, { method: 'PUT', body: JSON.stringify({ password }) })
  if (r.status >= 300) throw new AccountError('Supabase Auth did not change the password.', 502)
  if (revoke) await rpc(config, 'account_revoke_sessions', { p_user: id })
  return account
}

export async function setActive(config: GuardConfig, id: string, active: boolean, adminId: string): Promise<Account> {
  const account = await registryEntry(config, id)
  if (!active && id === adminId) throw new AccountError('You can’t deactivate the account you are signed in with.')
  // The registry first: it refuses to deactivate the last active administrator.
  await rpc(config, 'account_upsert', { p_user: id, p_email: account.email, p_kind: account.kind, p_active: active, p_by: 'console' })
  await ban(config, id, !active)
  if (!active) await rpc(config, 'account_revoke_sessions', { p_user: id })
  return { ...account, active }
}

export async function revokeSessions(config: GuardConfig, id: string): Promise<number> {
  await registryEntry(config, id)
  return rpc<number>(config, 'account_revoke_sessions', { p_user: id })
}

export const audit = (config: GuardConfig, admin: { id: string; label: string }, action: string, target: string, updated: Record<string, unknown>) =>
  rpc(config, 'account_audit', { p_admin: admin.id, p_label: admin.label, p_action: action, p_target: target, p_updated: updated }).catch(() => {})

// ---- recent re-authentication ----

/** A short-lived proof that this administrator re-entered their password, bound to their user id. */
export function issueReauth(config: GuardConfig, adminId: string, now = Date.now()): string {
  const until = now + REAUTH_MS
  return `${until}.${createHmac('sha256', config.hashSecret).update(`reauth\n${adminId}\n${until}`).digest('hex')}`
}
export function checkReauth(config: GuardConfig, adminId: string, token: unknown, now = Date.now()): boolean {
  if (typeof token !== 'string' || token.length > 200) return false
  const [until, mac] = token.split('.')
  if (!/^\d+$/.test(until) || Number(until) < now || !mac) return false
  const expected = createHmac('sha256', config.hashSecret).update(`reauth\n${adminId}\n${until}`).digest('hex')
  return mac.length === expected.length && timingSafeEqual(Buffer.from(mac), Buffer.from(expected))
}
