import { Appearance } from './Appearance'
import { Eye, EyeOff, LogIn } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { signIn } from '../services/auth'
import { primaryButton } from './ActionButtons'
import { BrandLogo } from './BrandLogo'
import { APP_NAME, ORGANIZATION } from '../config/brand'

const inputClass =
  'h-11 w-full rounded-md border border-control bg-surface px-3 text-[15px] text-ink transition-colors sm:h-10 sm:text-sm ' +
  'hover:border-faint focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25'

export function LoginPage() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(await signIn(username, password))
    setBusy(false)
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="login-appearance"><Appearance /></div>
        <div className="w-full max-w-sm">
          <div className="flex flex-col items-center text-center">
            <h1><BrandLogo variant="stacked" className="login-brand" /></h1>
          </div>

          <form
            onSubmit={submit}
            noValidate
            aria-describedby={error ? 'login-error' : undefined}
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

            {error && (
              <p id="login-error" role="alert" className="mt-4 rounded-md border border-notice-line bg-notice-bg px-3 py-2 text-[13px] text-danger">
                {error}
              </p>
            )}

            <button type="submit" disabled={busy} className={`${primaryButton} mt-5 w-full disabled:opacity-60`}>
              <LogIn aria-hidden="true" className="size-4" strokeWidth={1.75} />
              {busy ? 'Signing in…' : 'Sign In'}
            </button>
          </form>
        </div>
      </main>
      <footer className="login-footer px-4 pt-2 text-center text-xs leading-relaxed text-muted">
        <p className="mx-auto max-w-[60ch]">
          {APP_NAME} is a private ministry workspace intended for authorized {ORGANIZATION} personnel. Unauthorized access,
          redistribution, and automated data collection are prohibited.
        </p>
      </footer>
    </div>
  )
}
