import { Appearance } from './Appearance'
import { Eye, EyeOff, LockKeyhole, LogIn } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { formatCountdown } from '../../shared/loginPolicy'
import { signIn, signInCooldown, type SignInResult } from '../services/auth'
import { primaryButton } from './ActionButtons'
import { AnimatedLogo } from './AnimatedLogo'
import { APP_NAME } from '../config/brand'

const inputClass =
  'h-11 w-full rounded-md border border-control bg-surface px-3 text-[15px] text-ink transition-colors sm:h-10 sm:text-sm ' +
  'hover:border-faint focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25'

/** Only to ask the server about the right cooldown after a reload; it is not a security control. */
const LAST_USER = 'eccm.login.user'
const lastUser = () => {
  try {
    return localStorage.getItem(LAST_USER) ?? ''
  } catch {
    return ''
  }
}
const spoken = (seconds: number) =>
  seconds >= 3600 ? 'about an hour' : seconds >= 90 ? `about ${Math.round(seconds / 60)} minutes` : `${seconds} seconds`

type Notice = Exclude<SignInResult, { ok: true }>

export function LoginPage() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  /** When the server's cooldown ends, in this device's clock. The server enforces it either way. */
  const [until, setUntil] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [announce, setAnnounce] = useState('')
  const name = useRef('')
  useEffect(() => {
    name.current = username
  }, [username])

  const applyCooldown = (next: number | null) => {
    const t = Date.now()
    setNow(t)
    setUntil(next && next > t ? next : null)
    if (next && next > t) setAnnounce(`Try again in ${spoken(Math.ceil((next - t) / 1000))}.`)
  }

  // Ask the server on open, when the page is shown again, and when the tab returns to the front.
  useEffect(() => {
    let live = true
    const check = () => void signInCooldown(name.current || lastUser()).then((next) => live && next && applyCooldown(next))
    const onVisible = () => document.visibilityState === 'visible' && check()
    check()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pageshow', check)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('pageshow', check)
    }
  }, [])

  // Tick while a cooldown runs; when it ends, confirm with the server before enabling sign-in.
  useEffect(() => {
    if (!until) return
    let live = true
    const id = window.setInterval(() => {
      const t = Date.now()
      setNow(t)
      if (t < until) return
      window.clearInterval(id)
      void signInCooldown(name.current || lastUser()).then((next) => {
        if (!live) return
        applyCooldown(next)
        if (!next) {
          setNotice(null)
          setAnnounce('You can try signing in again.')
        }
      })
    }, 250)
    return () => {
      live = false
      window.clearInterval(id)
    }
  }, [until])

  const cooling = until !== null && now < until
  const waiting = until !== null // until the server confirms the cooldown is over

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy || waiting) return
    setBusy(true)
    try {
      localStorage.setItem(LAST_USER, username.trim())
    } catch {
      /* Private browsing may block storage; the server still knows the cooldown. */
    }
    const result = await signIn(username, password)
    setBusy(false)
    if (result.ok) return
    if (result.kind === 'cooldown') applyCooldown(result.until)
    setNotice(result)
  }

  const remaining = until ? Math.max(0, Math.ceil((until - now) / 1000)) : 0
  const tone = notice?.kind === 'invalid' || notice?.kind === 'missing' ? 'text-danger' : 'text-ink'

  return (
    <div className="flex min-h-dvh flex-col">
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="login-appearance"><Appearance /></div>
        <div className="w-full max-w-sm">
          <div className="flex flex-col items-center text-center">
            <h1><AnimatedLogo variant="stacked" mode="loop" holdMs={5000} className="login-brand" /></h1>
          </div>

          <form
            onSubmit={submit}
            noValidate
            aria-describedby={waiting ? 'login-cooldown' : notice ? 'login-error' : undefined}
            className="mt-8 rounded-lg border border-line bg-surface p-5"
          >
            <label htmlFor="username" className="mb-1.5 block text-sm font-medium">
              Username
            </label>
            <input
              id="username"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className={inputClass}
            />

            <label htmlFor="password" className="mt-4 mb-1.5 block text-sm font-medium">
              Password
            </label>
            <div className="relative">
              <input
                id="password"
                name="password"
                type={show ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`${inputClass} pr-11`}
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                aria-label={show ? 'Hide password' : 'Show password'}
                aria-pressed={show}
                className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded text-faint transition-colors hover:bg-raised hover:text-ink"
              >
                {show ? <EyeOff className="size-4" strokeWidth={1.75} /> : <Eye className="size-4" strokeWidth={1.75} />}
              </button>
            </div>

            {waiting ? (
              <div id="login-cooldown" className="login-cooldown mt-4 flex gap-2.5 rounded-md border border-notice-line bg-notice-bg px-3 py-2.5 text-[13px] text-ink">
                <LockKeyhole aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-accent" strokeWidth={1.75} />
                <div className="min-w-0">
                  <p role="status">
                    Too many unsuccessful login attempts. For security purposes, please wait before trying again.
                    <span className="sr-only"> {announce}</span>
                  </p>
                  <p role="timer" aria-live="off" className="mt-1 font-semibold">
                    Try again in <span className="tabular-nums">{formatCountdown(cooling ? remaining : 0)}</span>
                  </p>
                </div>
              </div>
            ) : (
              notice && (
                <p id="login-error" role="alert" className={`mt-4 rounded-md border border-notice-line bg-notice-bg px-3 py-2 text-[13px] ${tone}`}>
                  {notice.message}
                </p>
              )
            )}
            {!waiting && <p className="sr-only" role="status">{announce === 'You can try signing in again.' ? announce : ''}</p>}

            <button
              type="submit"
              disabled={busy || waiting}
              aria-disabled={busy || waiting}
              className={`${primaryButton} mt-5 w-full disabled:cursor-not-allowed disabled:opacity-60`}
            >
              {waiting ? <LockKeyhole aria-hidden="true" className="size-4" strokeWidth={1.75} /> : <LogIn aria-hidden="true" className="size-4" strokeWidth={1.75} />}
              {busy ? 'Signing in…' : 'Sign In'}
            </button>
          </form>
        </div>
      </main>
      <footer className="login-footer px-4 pt-2 text-center text-xs leading-relaxed text-muted">
        <p>&copy; 2026 {APP_NAME}. All rights reserved.</p>
      </footer>
    </div>
  )
}
