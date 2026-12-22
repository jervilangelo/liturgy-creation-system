import { Eye, EyeOff, LockKeyhole, LogIn, ShieldCheck } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { formatCountdown } from '../../shared/loginPolicy'
import { primaryButton } from '../components/ActionButtons'
import { Appearance } from '../components/Appearance'
import { BrandLogo } from '../components/BrandLogo'
import { Activity } from '../components/Skeleton'
import { adminCooldown, adminSignIn, confirmAdmin, type AdminSignIn } from './data'

const inputClass =
  'h-11 w-full rounded-md border border-control bg-surface px-3 text-[15px] text-ink transition-colors sm:h-10 sm:text-sm ' +
  'hover:border-faint focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25'
const STAGE = { verify: 'Verifying administrator credentials…', session: 'Establishing secure session…', prepare: 'Preparing your admin workspace…' } as const
type Notice = Exclude<AdminSignIn, { ok: true }>

/** The dedicated administrator sign-in. No registration, no links into the workspace. */
export function AdminLogin({ notice: initial, onSignedIn }: { notice?: string; onSignedIn: (label: string) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [stage, setStage] = useState<keyof typeof STAGE | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [until, setUntil] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const address = useRef('')
  useEffect(() => {
    address.current = email
  }, [email])

  const applyCooldown = (next: number | null) => {
    setNow(Date.now())
    setUntil(next && next > Date.now() ? next : null)
  }
  useEffect(() => {
    let live = true
    const check = () => void (address.current && adminCooldown(address.current).then((next) => live && next && applyCooldown(next)))
    const onVisible = () => document.visibilityState === 'visible' && check()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])
  useEffect(() => {
    if (!until) return
    const id = window.setInterval(() => {
      const t = Date.now()
      setNow(t)
      if (t < until) return
      window.clearInterval(id)
      void adminCooldown(address.current).then((next) => {
        applyCooldown(next)
        if (!next) setNotice(null)
      })
    }, 250)
    return () => window.clearInterval(id)
  }, [until])

  const waiting = until !== null
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (stage || waiting) return
    setNotice(null)
    const result = await adminSignIn(email, password, setStage)
    if (result.ok) {
      setStage('prepare')
      const me = await confirmAdmin()
      if (me) return onSignedIn(me.label)
      setStage(null)
      setNotice({ ok: false, kind: 'unavailable', message: 'Administrator access could not be confirmed. Try again.' })
      return
    }
    setStage(null)
    if (result.kind === 'cooldown') applyCooldown(result.until)
    setNotice(result)
  }
  const remaining = until ? Math.max(0, Math.ceil((until - now) / 1000)) : 0

  return (
    <div className="admin-login">
      <div className="login-appearance"><Appearance /></div>
      <main>
        <div className="admin-login-head">
          <BrandLogo variant="stacked" className="admin-login-logo" />
          <h1>Administration</h1>
          <p>Sign in to manage your workspace.</p>
        </div>
        <form onSubmit={submit} noValidate aria-describedby={waiting ? 'admin-cooldown' : notice ? 'admin-error' : undefined} className="admin-login-form">
          <label htmlFor="admin-email">Administrator email</label>
          <input id="admin-email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} required value={email} onChange={(e) => setEmail(e.target.value)} onBlur={() => email && void adminCooldown(email).then((n) => n && applyCooldown(n))} className={inputClass} />
          <label htmlFor="admin-password">Password</label>
          <div className="relative">
            <input id="admin-password" type={show ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={`${inputClass} pr-11`} />
            <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} className="admin-eye">
              {show ? <EyeOff className="size-4" strokeWidth={1.75} /> : <Eye className="size-4" strokeWidth={1.75} />}
            </button>
          </div>
          {waiting ? (
            <div id="admin-cooldown" className="admin-notice">
              <LockKeyhole aria-hidden="true" className="size-4 shrink-0 text-accent" strokeWidth={1.75} />
              <div>
                <p role="status">{notice?.message ?? 'Too many unsuccessful login attempts. For security purposes, please wait before trying again.'}</p>
                <p role="timer" aria-live="off" className="font-semibold">Try again in <span className="tabular-nums">{formatCountdown(remaining)}</span></p>
              </div>
            </div>
          ) : notice ? (
            <p id="admin-error" role="alert" className={`admin-notice ${notice.kind === 'lastTry' ? '' : 'is-error'}`}>{notice.message}</p>
          ) : initial && !stage ? (
            <p role="status" className="admin-notice">{initial}</p>
          ) : null}
          <button type="submit" disabled={!!stage || waiting} className={`${primaryButton} w-full disabled:cursor-not-allowed disabled:opacity-60`}>
            {stage ? <Activity /> : waiting ? <LockKeyhole aria-hidden="true" className="size-4" strokeWidth={1.75} /> : <LogIn aria-hidden="true" className="size-4" strokeWidth={1.75} />}
            {stage ? STAGE[stage] : 'Sign In'}
          </button>
        </form>
        <p className="admin-login-note"><ShieldCheck aria-hidden="true" size={14} strokeWidth={1.75} /> Authorized administrators only.</p>
      </main>
    </div>
  )
}
