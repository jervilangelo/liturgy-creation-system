import type { Session } from '@supabase/supabase-js'
import { lazy, Suspense, useEffect, useState } from 'react'
import App from './App'
import { LoginPage } from './components/LoginPage'
import { useModule } from './lib/router'
import { supabase } from './lib/supabase'
import { signOut } from './services/auth'

// Service Review loads only when first opened, so Liturgy Planning stays as light as before.
const ServiceReviewPage = lazy(() => import('./pages/ServiceReviewPage'))

/** Production: everything sits behind the shared-account sign-in. Prototype (no Supabase): open. */
export default function Root() {
  const [session, setSession] = useState<Session | null | undefined>(supabase ? undefined : null)
  const module = useModule()

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  if (!supabase) return <App />
  if (session === undefined) return null // reading the stored session; avoids a login flash
  if (!session) return <LoginPage />

  const reviewing = module === 'review'
  const onSignOut = () => void signOut()
  return (
    <>
      {/* Planning stays mounted while Service Review is open, so its draft, live connection and
          any pending typing are kept exactly as they were. */}
      <div hidden={reviewing}>
        <App onSignOut={onSignOut} module="planning" active={!reviewing} />
      </div>
      {reviewing && (
        <Suspense fallback={<p role="status" className="mx-auto max-w-6xl px-4 py-6 text-sm text-muted sm:px-6">Loading Service Review...</p>}>
          <ServiceReviewPage onSignOut={onSignOut} />
        </Suspense>
      )}
    </>
  )
}
