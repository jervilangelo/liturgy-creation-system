import type { Session } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import App from './App'
import { LoginPage } from './components/LoginPage'
import { supabase } from './lib/supabase'
import { signOut } from './services/auth'

/** Production: everything sits behind the shared-account sign-in. Prototype (no Supabase): open. */
export default function Root() {
  const [session, setSession] = useState<Session | null | undefined>(supabase ? undefined : null)

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  if (!supabase) return <App />
  if (session === undefined) return null // reading the stored session; avoids a login flash
  if (!session) return <LoginPage />
  return <App onSignOut={() => void signOut()} />
}

