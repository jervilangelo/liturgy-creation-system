import type { Session } from '@supabase/supabase-js'
import { lazy, Suspense, useEffect, useState } from 'react'
import App from './App'
import { LoadingScreen, type StartupStatus } from './components/LoadingScreen'
import { LoginPage } from './components/LoginPage'
import { useModule } from './lib/router'
import { supabase } from './lib/supabase'
import { signOut } from './services/auth'

const WorshipPage = lazy(() => import('./pages/WorshipPage').catch(() => ({
  default: () => <LoadingScreen status="failed" />,
})))

const BulletinPage = lazy(() => import('./pages/BulletinPage').catch(() => ({
  default: () => <LoadingScreen status="failed" />,
})))

const StudyAreaPage = lazy(() => import('./pages/StudyAreaPage').catch(() => ({
  default: () => <LoadingScreen status="failed" />,
})))

const ServiceReviewPage = lazy(() => import('./pages/ServiceReviewPage').catch(() => ({
  default: function ReviewUnavailable({ onStartup }: { onStartup?: (status: StartupStatus) => void }) {
    useEffect(() => onStartup?.('failed'), [onStartup])
    return onStartup ? <></> : <LoadingScreen status="failed" />
  },
})))

/** Production restores the stored session before deciding whether to show sign-in. */
export default function Root() {
  const [session, setSession] = useState<Session | null | undefined>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!supabase) return
    let restoring = true
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'INITIAL_SESSION') return // getSession also reports restoration errors
      restoring = false
      setSession(next)
    })
    supabase.auth.getSession().then(({ data, error }) => {
      if (!restoring) return
      if (error) setFailed(true)
      else setSession(data.session)
    }).catch(() => {
      if (restoring) setFailed(true)
    })
    return () => {
      restoring = false
      data.subscription.unsubscribe()
    }
  }, [])

  if (!supabase) return <App />
  if (session === undefined) return <LoadingScreen session status={failed ? 'failed' : 'loading'} />
  if (!session) return <LoginPage />
  return <Workspace key={session.user.id} />
}

function Workspace() {
  const module = useModule()
  const reviewing = module === 'review'
  const studying = module === 'study'
  const worship = module === 'worship'
  const bulletin = module === 'bulletin'
  const independent = studying || worship || bulletin
  const [planningMounted, setPlanningMounted] = useState(!independent)
  if (!independent && !planningMounted) setPlanningMounted(true)
  const [planning, setPlanning] = useState<StartupStatus>('loading')
  const [review, setReview] = useState<StartupStatus>(reviewing ? 'loading' : 'ready')
  // Stop reporting after initial entry so later refreshes use inline feedback.
  const started = independent || planning === 'ready' && (!reviewing || review === 'ready')
  const failed = planning === 'failed' || (reviewing && review === 'failed')
  const onSignOut = () => void signOut()

  return (
    <>
      <LoadingScreen status={started ? 'ready' : failed ? 'failed' : 'loading'} />
      <div inert={!started} aria-hidden={!started}>
        {/* Keep planning mounted to preserve the draft and live connection across modules. */}
        {planningMounted && <div hidden={reviewing || independent}>
          <App onSignOut={onSignOut} module="planning" active={started && module === 'planning'} onStartup={started ? undefined : setPlanning} />
        </div>}
        {worship && <Suspense fallback={<LoadingScreen status="loading" />}>
          <WorshipPage onSignOut={onSignOut} />
        </Suspense>}
        {bulletin && <Suspense fallback={<LoadingScreen status="loading" />}>
          <BulletinPage onSignOut={onSignOut} />
        </Suspense>}
        {studying && <Suspense fallback={<LoadingScreen status="loading" />}>
          <StudyAreaPage onSignOut={onSignOut} />
        </Suspense>}
        {reviewing && (
          <Suspense fallback={<p role="status" className="mx-auto max-w-6xl px-4 py-6 text-sm text-muted sm:px-6">Loading Service Review...</p>}>
            <ServiceReviewPage onSignOut={onSignOut} onStartup={started ? undefined : setReview} />
          </Suspense>
        )}
      </div>
    </>
  )
}
