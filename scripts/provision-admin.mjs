#!/usr/bin/env node
/**
 * Creates an Admin Console administrator, or resets an administrator's password.
 *
 *   npm run admin:provision
 *
 * Asks for the administrator's email and a password at hidden prompts; nothing is stored in the
 * repository, in Vercel or in the browser. The account is a separate Supabase Auth user listed in
 * public.workspace_admins. The shared planning account can never be made an administrator.
 * Needs the Supabase CLI signed in and linked (npx supabase link), or SUPABASE_URL and
 * SUPABASE_SERVICE_ROLE_KEY for this one run. Admin Console sessions are kept per browser tab and
 * end after 30 idle minutes or 8 hours, so an old session ends on its own soon after a reset.
 */
import { execSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { createClient } from '@supabase/supabase-js'

const MIN_LENGTH = 14
let url = process.env.SUPABASE_URL
let serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !serviceKey) {
  const ref = existsSync('supabase/.temp/linked-project.json')
    ? JSON.parse(readFileSync('supabase/.temp/linked-project.json', 'utf8')).ref
    : existsSync('supabase/.temp/project-ref') ? readFileSync('supabase/.temp/project-ref', 'utf8').trim() : ''
  if (!ref) {
    console.error('Link the project first (npx supabase link) or set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.')
    process.exit(1)
  }
  // Read in memory only, through the signed-in CLI.
  const out = execSync(`npx supabase projects api-keys --project-ref ${ref} --reveal -o json`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], shell: true })
  const keys = JSON.parse(out.slice(Math.min(...['[', '{'].map((c) => out.indexOf(c)).filter((i) => i >= 0))))
  const list = Array.isArray(keys) ? keys : keys.keys ?? []
  url ||= `https://${ref}.supabase.co`
  serviceKey ||= list.find((k) => k.name === 'service_role')?.api_key ?? list.find((k) => k.type === 'secret')?.api_key
  if (!serviceKey) {
    console.error('Could not read the project keys from the Supabase CLI.')
    process.exit(1)
  }
}

const ask = (question, hidden = false) =>
  new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    if (hidden) rl._writeToOutput = (s) => rl.output.write(s.startsWith(question) ? s : '')
    rl.question(question, (answer) => {
      rl.close()
      if (hidden) process.stdout.write('\n')
      resolve(answer.trim())
    })
  })

const email = (await ask('Administrator email: ')).toLowerCase()
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.endsWith('@eccm-liturgy.invalid')) {
  console.error('Enter a real email address. The shared planning account cannot be an administrator.')
  process.exit(1)
}
const password = await ask(`Password (at least ${MIN_LENGTH} characters): `, true)
if (password.length < MIN_LENGTH) {
  console.error(`Use at least ${MIN_LENGTH} characters.`)
  process.exit(1)
}
if ((await ask('Repeat the password: ', true)) !== password) {
  console.error('The passwords do not match. Nothing changed.')
  process.exit(1)
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
const { data: users, error: listError } = await admin.auth.admin.listUsers({ perPage: 1000 })
if (listError) throw listError
let user = users.users.find((u) => u.email === email)
if (user) {
  const { error } = await admin.auth.admin.updateUserById(user.id, { password, email_confirm: true, ban_duration: 'none' })
  if (error) throw error
  console.log(`Password updated for ${email}.`)
} else {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { role: 'workspace-admin' } })
  if (error) throw error
  user = data.user
  console.log(`Administrator account ${email} created.`)
}
const { error: grantError } = await admin.from('workspace_admins').upsert({ user_id: user.id, label: email }, { onConflict: 'user_id' })
if (grantError) throw grantError
console.log('Administrator access granted. Sign in at /admin.')
