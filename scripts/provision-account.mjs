#!/usr/bin/env node
/**
 * Creates or updates the single shared planning account in Supabase Auth.
 *
 *   npm run account:provision            first setup, or to rotate the password
 *
 * Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment of this one run
 * (never in Vercel's browser variables, never committed). The password is typed at a
 * hidden prompt and is not stored anywhere. After a password change every device is
 * signed out, so the old password stops working everywhere.
 */
import { execSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { createClient } from '@supabase/supabase-js'

const USERNAME = process.env.PLANNING_USERNAME || 'eccmplanning'
const EMAIL = `${USERNAME}@eccm-liturgy.invalid`
const MIN_LENGTH = 12

let url = process.env.SUPABASE_URL
let serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
let publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY
if (!url || !serviceKey || !publishableKey) {
  // Read them from the linked project through the signed-in Supabase CLI, in memory only.
  const ref = existsSync('supabase/.temp/linked-project.json')
    ? JSON.parse(readFileSync('supabase/.temp/linked-project.json', 'utf8')).ref
    : existsSync('supabase/.temp/project-ref')
      ? readFileSync('supabase/.temp/project-ref', 'utf8').trim()
      : ''
  if (!ref) {
    console.error('Link the project first (npx supabase link) or set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY.')
    process.exit(1)
  }
  const out = execSync(`npx supabase projects api-keys --project-ref ${ref} -o json`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], shell: true })
  const keys = JSON.parse(out.slice(out.indexOf('[')))
  const pick = (...names) => keys.find((k) => names.includes(k.name) || names.includes(k.type))?.api_key
  url ||= `https://${ref}.supabase.co`
  serviceKey ||= pick('service_role', 'secret')
  publishableKey ||= pick('anon', 'publishable')
  if (!serviceKey || !publishableKey) {
    console.error('Could not read the project keys from the Supabase CLI.')
    process.exit(1)
  }
}

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    rl._writeToOutput = (s) => rl.output.write(s.startsWith(question) ? s : '')
    rl.question(question, (answer) => {
      rl.close()
      process.stdout.write('\n')
      resolve(answer)
    })
  })
}

const password = await askHidden(`New password for "${USERNAME}": `)
if (password.length < MIN_LENGTH) {
  console.error(`Use at least ${MIN_LENGTH} characters.`)
  process.exit(1)
}
if ((await askHidden('Repeat the password: ')) !== password) {
  console.error('The passwords do not match. Nothing changed.')
  process.exit(1)
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
const { data: list, error: listError } = await admin.auth.admin.listUsers({ perPage: 1000 })
if (listError) throw listError
const existing = list.users.find((u) => u.email === EMAIL)

if (existing) {
  const { error } = await admin.auth.admin.updateUserById(existing.id, { password, email_confirm: true, ban_duration: 'none' })
  if (error) throw error
  // Sign out every device: sign in once with the new password, then revoke all sessions.
  const client = createClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { error: signInError } = await client.auth.signInWithPassword({ email: EMAIL, password })
  if (signInError) throw signInError
  await client.auth.signOut({ scope: 'global' })
  console.log(`Password changed for "${USERNAME}". All devices were signed out.`)
} else {
  const { error } = await admin.auth.admin.createUser({
    email: EMAIL,
    password,
    email_confirm: true,
    user_metadata: { username: USERNAME },
  })
  if (error) throw error
  console.log(`Shared account "${USERNAME}" created and confirmed.`)
}
