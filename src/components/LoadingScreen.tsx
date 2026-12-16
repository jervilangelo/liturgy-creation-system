import { useEffect, useState } from 'react'
import { LoaderCircle } from 'lucide-react'
import { primaryButton } from './ActionButtons'

export type StartupStatus = 'loading' | 'ready' | 'failed'

export function LoadingScreen({ status, session = false }: { status: StartupStatus; session?: boolean }) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (status !== 'loading') return
    const timer = window.setTimeout(() => setSlow(true), 20_000)
    return () => window.clearTimeout(timer)
  }, [status])

  const failed = status === 'failed' || slow
  const done = status === 'ready'
  return (
    <div
      aria-hidden={done}
      inert={done}
      className={`workspace-loading fixed inset-0 z-50 grid h-dvh place-items-center overflow-y-auto bg-ground text-center ${done ? 'invisible opacity-0' : ''}`}
    >
      <div className="flex flex-col items-center gap-5 pt-10 motion-safe:animate-[workspace-in_180ms_ease-out]">
        <img
          src={`${import.meta.env.BASE_URL}img/logo.png`}
          alt="Evangelical Covenant Church Manila"
          width={990}
          height={830}
          className="h-20 w-auto"
        />
        {failed ? (
          <>
            <p role="alert" className="max-w-xs text-sm text-muted">
              {status === 'loading' ? 'This is taking longer than expected.' : session ? 'Could not restore your session.' : 'Could not load your workspace.'}
              {' '}Check your connection and try again.
            </p>
            <button className={primaryButton} onClick={() => window.location.reload()}>Retry</button>
          </>
        ) : (
          <p role="status" className="flex items-center gap-2 text-sm text-muted">
            <LoaderCircle aria-hidden="true" className="size-4 text-accent motion-safe:animate-spin" />
            {session ? 'Checking your session…' : 'Preparing your workspace…'}
          </p>
        )}
      </div>
    </div>
  )
}
