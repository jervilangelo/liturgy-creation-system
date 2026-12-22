import { Eye, EyeOff, KeyRound, LogOut, Plus, Search, ShieldCheck, Wand2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { primaryButton, secondaryButton } from '../components/ActionButtons'
import { Activity } from '../components/Skeleton'
import { useAdmin } from './context'
import { createAccount, hasReauth, loadAccounts, reauthenticate, revokeAccountSessions, setAccountActive, setAccountPassword, type Account } from './data'
import { ConfirmDialog } from './LovPage'
import { when } from './tone'
import { generatePassword } from './passwords'
import { Pill, StatCard } from './ui'

const strength = (p: string, kind: Account['kind']) => {
  const min = kind === 'admin' ? 14 : 12
  if (p.length < min) return { ok: false, text: `At least ${min} characters` }
  if (!/[a-zA-Z]/.test(p) || !/\d/.test(p)) return { ok: false, text: 'Use letters and numbers' }
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z0-9]/].filter((r) => r.test(p)).length
  return { ok: true, text: p.length >= 18 && classes >= 3 ? 'Strong' : 'Acceptable' }
}

/**
 * Account Management: login accounts only (not planner profiles). Changes run on the server with
 * Supabase Auth, after the administrator re-enters their password; nothing here sees or stores a
 * password, and every change is in the audit log.
 */
export function AccountsPage() {
  const admin = useAdmin()
  const [accounts, setAccounts] = useState<Account[] | null>(null)
  const [me, setMe] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [creating, setCreating] = useState(false)
  const [passwordFor, setPasswordFor] = useState<Account | null>(null)
  const [confirm, setConfirm] = useState<{ account: Account; kind: 'deactivate' | 'activate' | 'revoke' } | null>(null)
  const [reauth, setReauth] = useState<(() => void) | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const r = await loadAccounts()
      setAccounts(r.accounts)
      setMe(r.me)
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  useEffect(() => {
    let live = true
    loadAccounts().then((r) => { if (live) { setAccounts(r.accounts); setMe(r.me) } }, (e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [])

  /** Runs a sensitive step, asking for the administrator password first when needed. */
  const guarded = (step: () => void) => (hasReauth() ? step() : setReauth(() => step))
  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true)
    setMessage(null)
    try {
      await fn()
      setMessage(done)
      await load()
      await admin.reloadAudit()
    } catch (e) {
      const err = e as Error & { code?: string }
      if (err.code === 'reauth') setReauth(() => () => void run(fn, done))
      else setMessage(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (error && !accounts) return <div className="admin-page"><p role="alert" className="admin-banner is-error">Accounts could not be loaded: {error}</p><button type="button" className={secondaryButton} onClick={() => void load()}>Try Again</button></div>
  if (!accounts) return <div className="admin-page" aria-busy="true"><p role="status" className="admin-muted"><Activity /> Loading account information…</p><div className="admin-cards">{Array.from({ length: 4 }, (_, i) => <div key={i} className="admin-stat-card is-skeleton" />)}</div></div>

  const term = q.trim().toLowerCase()
  const shown = accounts.filter((a) => !term || a.email.includes(term) || (a.username ?? '').includes(term))
  const activeAdmins = accounts.filter((a) => a.kind === 'admin' && a.active).length

  return (
    <div className="admin-page">
      <section className="admin-cards" aria-label="Summary">
        <StatCard label="Accounts" value={accounts.length} />
        <StatCard label="Active" value={accounts.filter((a) => a.active).length} />
        <StatCard label="Inactive" value={accounts.filter((a) => !a.active).length} />
        <StatCard label="Administrators" value={accounts.filter((a) => a.kind === 'admin').length} note={`${activeAdmins} active`} />
      </section>
      <p className="admin-muted">Login accounts decide who can sign in. Planner names (“Who is planning?”) are managed separately in Planner Profiles, and several people may share one workspace account.</p>
      <div className="admin-toolbar">
        <label className="admin-search"><Search size={15} aria-hidden="true" /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search accounts" aria-label="Search accounts" /></label>
        <button type="button" className={primaryButton} onClick={() => guarded(() => setCreating(true))}><Plus size={15} aria-hidden="true" /> Create Account</button>
      </div>
      {message && <p role="status" className="admin-banner is-info">{message}</p>}

      <div className="admin-table-wrap">
        <table className="admin-table admin-accounts">
          <thead><tr><th scope="col">Account</th><th scope="col">Type</th><th scope="col">Status</th><th scope="col">Created</th><th scope="col">Last sign-in</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {shown.map((a) => (
              <tr key={a.id} className={a.active ? undefined : 'is-inactive'}>
                <th scope="row" data-label="Account">
                  <span className="admin-account-id">{a.username ?? a.email}</span>
                  {a.shared && <span className="admin-tag">Shared workspace account</span>}
                  {a.id === me && <span className="admin-tag">You</span>}
                </th>
                <td data-label="Type">{a.kind === 'admin' ? <span className="admin-kind"><ShieldCheck size={14} aria-hidden="true" /> Administrator</span> : 'Workspace'}</td>
                <td data-label="Status"><Pill tone={a.active ? 'ok' : 'muted'}>{a.active ? 'Active' : 'Inactive'}</Pill></td>
                <td data-label="Created">{a.createdAt ? when(a.createdAt) : '—'}</td>
                <td data-label="Last sign-in">{a.lastSignIn ? when(a.lastSignIn) : 'Never'}</td>
                <td className="admin-row-actions">
                  <button type="button" className={secondaryButton} disabled={busy} onClick={() => guarded(() => setPasswordFor(a))}><KeyRound size={14} aria-hidden="true" /> Password</button>
                  <button type="button" className="admin-icon-btn" disabled={busy} aria-label={`Sign ${a.username ?? a.email} out everywhere`} title="Sign out everywhere" onClick={() => setConfirm({ account: a, kind: 'revoke' })}><LogOut size={15} /></button>
                  {a.active
                    ? <button type="button" className={secondaryButton} disabled={busy || a.id === me || (a.kind === 'admin' && activeAdmins <= 1)} title={a.id === me ? 'You can’t deactivate your own account' : a.kind === 'admin' && activeAdmins <= 1 ? 'The last active administrator can’t be deactivated' : undefined} onClick={() => setConfirm({ account: a, kind: 'deactivate' })}>Deactivate</button>
                    : <button type="button" className={secondaryButton} disabled={busy} onClick={() => setConfirm({ account: a, kind: 'activate' })}>Activate</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!shown.length && <p className="admin-empty">No accounts match.</p>}

      {creating && <CreateDialog onCancel={() => setCreating(false)} onCreate={(input) => { setCreating(false); void run(() => createAccount(input), `Account created: ${input.identifier.trim().toLowerCase()}.`) }} />}
      {passwordFor && <PasswordDialog account={passwordFor} onCancel={() => setPasswordFor(null)} onSave={(password, revoke) => { const a = passwordFor; setPasswordFor(null); void run(() => setAccountPassword(a.id, password, revoke), `Password changed for ${a.username ?? a.email}${revoke ? '; its sessions were signed out' : ''}.`) }} />}
      {confirm && (
        <ConfirmDialog
          title={confirm.kind === 'revoke' ? `Sign ${confirm.account.username ?? confirm.account.email} out everywhere?` : confirm.kind === 'deactivate' ? `Deactivate ${confirm.account.username ?? confirm.account.email}?` : `Activate ${confirm.account.username ?? confirm.account.email}?`}
          body={confirm.kind === 'revoke'
            ? `Every device signed in with this account must sign in again.${confirm.account.shared ? ' This is the shared workspace account: everyone using it is signed out.' : ''}`
            : confirm.kind === 'deactivate'
              ? `It can no longer sign in, and its open sessions end.${confirm.account.shared ? ' This is the shared workspace account: no one will be able to use the workspace with it.' : ''} Its records stay; you can activate it again.`
              : 'It can sign in again with its current password.'}
          action={confirm.kind === 'revoke' ? 'Sign Out Everywhere' : confirm.kind === 'deactivate' ? 'Deactivate' : 'Activate'}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            const c = confirm
            setConfirm(null)
            guarded(() => void run(
              () => (c.kind === 'revoke' ? revokeAccountSessions(c.account.id) : setAccountActive(c.account.id, c.kind === 'activate')),
              c.kind === 'revoke' ? 'Signed out everywhere.' : c.kind === 'deactivate' ? 'Account deactivated.' : 'Account activated.',
            ))
          }}
        />
      )}
      {reauth && <ReauthDialog onCancel={() => setReauth(null)} onDone={() => { const next = reauth; setReauth(null); next() }} />}
    </div>
  )
}

function PasswordInput({ id, value, onChange, label, autoComplete = 'new-password' }: { id: string; value: string; onChange: (v: string) => void; label: string; autoComplete?: string }) {
  const [show, setShow] = useState(false)
  return (
    <label className="admin-field" htmlFor={id}>
      <span>{label}</span>
      <span className="admin-password">
        <input id={id} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} spellCheck={false} maxLength={128} />
        <button type="button" className="admin-icon-btn" aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} onClick={() => setShow((s) => !s)}>{show ? <EyeOff size={15} /> : <Eye size={15} />}</button>
      </span>
    </label>
  )
}

function useDialog() {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => ref.current?.showModal(), [])
  return ref
}

function CreateDialog({ onCreate, onCancel }: { onCreate: (a: { identifier: string; kind: 'workspace' | 'admin'; password: string; active: boolean; confirmAdmin?: boolean }) => void; onCancel: () => void }) {
  const ref = useDialog()
  const [kind, setKind] = useState<'workspace' | 'admin'>('workspace')
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [active, setActive] = useState(true)
  const [confirmAdmin, setConfirmAdmin] = useState(false)
  const s = strength(password, kind)
  const idOk = kind === 'admin' ? /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(identifier.trim()) : /^[a-z0-9][a-z0-9._-]{2,39}$/i.test(identifier.trim())
  const ready = idOk && s.ok && password === again && (kind !== 'admin' || confirmAdmin)
  return (
    <dialog ref={ref} className="admin-dialog" aria-labelledby="create-title" onClose={onCancel}>
      <form onSubmit={(e) => { e.preventDefault(); if (ready) onCreate({ identifier, kind, password, active, confirmAdmin }) }}>
        <header><h2 id="create-title">Create Account</h2></header>
        <div className="admin-dialog-body">
          <fieldset className="admin-field">
            <legend>Account type</legend>
            <label className="admin-check"><input type="radio" name="kind" checked={kind === 'workspace'} onChange={() => setKind('workspace')} /> Workspace — signs in to ECCM Workspace with a username</label>
            <label className="admin-check"><input type="radio" name="kind" checked={kind === 'admin'} onChange={() => setKind('admin')} /> Administrator — signs in to this console with an email</label>
          </fieldset>
          <label className="admin-field"><span>{kind === 'admin' ? 'Email' : 'Username'}</span>
            <input value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="off" spellCheck={false} maxLength={kind === 'admin' ? 200 : 40} inputMode={kind === 'admin' ? 'email' : 'text'} />
            <small>{kind === 'admin' ? 'A real email the administrator can use.' : '3–40 letters, numbers, dots, dashes or underscores.'}</small>
          </label>
          <PasswordInput id="new-password" label="Password" value={password} onChange={setPassword} />
          <PasswordInput id="new-password-again" label="Confirm password" value={again} onChange={setAgain} />
          <div className="admin-field-row">
            <span className={`admin-strength ${s.ok ? 'is-ok' : ''}`} aria-live="polite">{password ? s.text : `${kind === 'admin' ? 14 : 12}+ characters, letters and numbers`}{again && password !== again ? ' · Passwords don’t match' : ''}</span>
            <button type="button" className={secondaryButton} onClick={() => { const p = generatePassword(); setPassword(p); setAgain(p) }}><Wand2 size={14} aria-hidden="true" /> Generate</button>
          </div>
          <label className="admin-check"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Active (can sign in now)</label>
          {kind === 'admin' && <label className="admin-check admin-warn-check"><input type="checkbox" checked={confirmAdmin} onChange={(e) => setConfirmAdmin(e.target.checked)} /> I confirm this person should have full administrator access.</label>}
          <p className="admin-muted">Share the password privately. It isn’t shown again or stored anywhere but Supabase Auth.</p>
        </div>
        <footer>
          <button type="button" className={secondaryButton} onClick={() => ref.current?.close()}>Cancel</button>
          <button type="submit" className={primaryButton} disabled={!ready}>Create Account</button>
        </footer>
      </form>
    </dialog>
  )
}

function PasswordDialog({ account, onSave, onCancel }: { account: Account; onSave: (password: string, revoke: boolean) => void; onCancel: () => void }) {
  const ref = useDialog()
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [revoke, setRevoke] = useState(!account.shared)
  const s = strength(password, account.kind)
  const ready = s.ok && password === again
  return (
    <dialog ref={ref} className="admin-dialog" aria-labelledby="pw-title" onClose={onCancel}>
      <form onSubmit={(e) => { e.preventDefault(); if (ready) onSave(password, revoke) }}>
        <header><h2 id="pw-title">Change Password</h2></header>
        <div className="admin-dialog-body">
          <p><strong>{account.username ?? account.email}</strong> <span className="admin-muted">· {account.kind === 'admin' ? 'Administrator' : 'Workspace'}</span></p>
          {account.shared && <p className="admin-banner is-warn" role="note">This is the shared workspace account. Everyone who uses it will need the new password; tell them before you change it.</p>}
          <PasswordInput id="pw" label="New password" value={password} onChange={setPassword} />
          <PasswordInput id="pw2" label="Confirm new password" value={again} onChange={setAgain} />
          <div className="admin-field-row">
            <span className={`admin-strength ${s.ok ? 'is-ok' : ''}`} aria-live="polite">{password ? s.text : `${account.kind === 'admin' ? 14 : 12}+ characters, letters and numbers`}{again && password !== again ? ' · Passwords don’t match' : ''}</span>
            <button type="button" className={secondaryButton} onClick={() => { const p = generatePassword(); setPassword(p); setAgain(p) }}><Wand2 size={14} aria-hidden="true" /> Generate</button>
          </div>
          <label className="admin-check"><input type="checkbox" checked={revoke} onChange={(e) => setRevoke(e.target.checked)} /> Sign this account out on every device</label>
        </div>
        <footer>
          <button type="button" className={secondaryButton} onClick={() => ref.current?.close()}>Cancel</button>
          <button type="submit" className={primaryButton} disabled={!ready}>Change Password</button>
        </footer>
      </form>
    </dialog>
  )
}

function ReauthDialog({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const ref = useDialog()
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <dialog ref={ref} className="admin-dialog" aria-labelledby="reauth-title" onClose={onCancel}>
      <form onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        setError(null)
        try {
          await reauthenticate(password)
          onDone()
        } catch (err) {
          setError((err as Error).message)
          setBusy(false)
        }
      }}>
        <header><h2 id="reauth-title">Confirm It’s You</h2></header>
        <div className="admin-dialog-body">
          <p className="admin-muted">Enter your administrator password to change accounts. You won’t be asked again for 10 minutes.</p>
          <PasswordInput id="reauth" label="Administrator password" value={password} onChange={setPassword} autoComplete="current-password" />
          {error && <p role="alert" className="admin-banner is-error">{error}</p>}
        </div>
        <footer>
          <button type="button" className={secondaryButton} onClick={() => ref.current?.close()}>Cancel</button>
          <button type="submit" className={primaryButton} disabled={!password || busy}>{busy ? <><Activity /> Confirming…</> : 'Confirm'}</button>
        </footer>
      </form>
    </dialog>
  )
}
