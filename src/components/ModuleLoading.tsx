import { useEffect, useLayoutEffect, useState } from 'react'
import type { Module } from '../lib/router'
import { MODULE_COPY, type ModuleState } from './moduleEntry'
import { primaryButton } from './ActionButtons'
import { Header } from './Header'
import { Activity } from './Skeleton'

// A loader that replaces another one (the code arriving, then the data) continues without
// fading in again, so the message never blinks.
let shown = 0
let lastShown = 0

export function ModuleLoading({ state, title, detail, error, onRetry }: {
  state: ModuleState
  title: string
  detail?: string
  error?: string
  onRetry?: () => void
}) {
  const [gone, setGone] = useState(state === 'ready')
  const [continued] = useState(() => shown > 0 || performance.now() - lastShown < 150)
  const [slow, setSlow] = useState(false)
  const [since] = useState(() => performance.now())
  useLayoutEffect(() => {
    if (gone) return
    shown++
    return () => {
      shown--
      lastShown = performance.now()
    }
  }, [gone])
  useEffect(() => {
    if (state === 'loading') {
      const t = window.setTimeout(() => setSlow(true), 20_000)
      return () => window.clearTimeout(t)
    }
    if (state === 'ready') {
      // Fade out only an indicator that has fully appeared; one still fading in just goes.
      const appeared = continued || performance.now() - since > 440
      const t = window.setTimeout(() => setGone(true), appeared ? 220 : 0)
      return () => window.clearTimeout(t)
    }
  }, [state, continued, since])
  if (gone) return null

  const retry = onRetry ?? (() => window.location.reload())
  return (
    <div className={'module-loading' + (state === 'ready' ? ' is-done' : '') + (continued ? ' is-continued' : '')} aria-hidden={state === 'ready'}>
      {state === 'failed' ? (
        <div className="module-loading-card" role="alert">
          <p className="module-loading-title">Could not open this workspace</p>
          <p className="module-loading-detail">{error || 'Check your connection and try again.'}</p>
          <button type="button" className={primaryButton + ' mt-4'} onClick={retry}>
            Try Again
          </button>
        </div>
      ) : (
        <div className="module-loading-card" role="status">
          <Activity className="module-loading-spinner" />
          <p className="module-loading-title">{title}</p>
          {detail && <p className="module-loading-detail">{detail}</p>}
          {slow && (
            <p className="module-loading-detail mt-3">
              This is taking longer than expected.{' '}
              <button type="button" className="module-loading-link" onClick={retry}>
                Reload
              </button>
            </p>
          )}
        </div>
      )}
    </div>
  )
}

/** The module's frame while its code arrives: sidebar and header stay usable. */
export function ModuleShell({ module, onSignOut, className = '', failed = false }: {
  module: Module
  onSignOut?: () => void
  className?: string
  failed?: boolean
}) {
  const copy = MODULE_COPY[module]
  return (
    <div className={'workspace min-h-dvh ' + className} data-module="preparing">
      <Header module={module} onSignOut={onSignOut} />
      <ModuleLoading
        state={failed ? 'failed' : 'loading'}
        title={copy.title}
        detail={copy.detail}
        error={failed ? 'This part of the app could not be downloaded. Check your connection and try again.' : undefined}
      />
    </div>
  )
}
