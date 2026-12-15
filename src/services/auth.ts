import { usernameToEmail } from '../config/auth'
import { supabase } from '../lib/supabase'

/** The signed-in session's access token, sent to the protected server endpoints. */
export async function getAccessToken(): Promise<string | null> {
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  return data.session?.access_token ?? null
}

/** Signs in the shared planning account. Returns a message suitable to show, or null on success. */
export async function signIn(username: string, password: string): Promise<string | null> {
  if (!supabase) return 'Sign-in is not available on this site.'
  if (!username.trim() || !password) return 'Enter the username and password.'
  const { error } = await supabase.auth.signInWithPassword({ email: usernameToEmail(username), password })
  if (!error) return null
  if (error.status === 429) return 'Too many attempts. Wait a minute, then try again.'
  if (error.status === 400 || error.code === 'invalid_credentials') return 'Incorrect username or password.'
  return 'Could not sign in. Check the connection and try again.'
}

/** Ends this device's session only; other devices stay signed in. */
export async function signOut(): Promise<void> {
  await supabase?.auth.signOut({ scope: 'local' })
}
