import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EDITOR_NAMES } from '../src/collab/identity'

// The real migrations against stand-ins for Supabase's auth schema and default grants.
const sql = (f: string) => readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8')
const ADMIN = '00000000-0000-4000-8000-00000000a001'
const ADMIN2 = '00000000-0000-4000-8000-00000000a002'
const PLANNING = '00000000-0000-4000-8000-00000000c003'
const SECOND = '00000000-0000-4000-8000-00000000d004'
const OTHER = '00000000-0000-4000-8000-00000000e005'
const EMAIL: Record<string, string> = { [ADMIN]: 'admin@example.org', [ADMIN2]: 'admin2@example.org', [PLANNING]: 'eccmplanning@eccm-liturgy.invalid', [SECOND]: 'youth@eccm-liturgy.invalid', [OTHER]: 'other@example.org' }
let db: PGlite

async function as<T>(who: string | 'service', query: string, params: unknown[] = []): Promise<T[]> {
  const claims = who === 'service' ? { role: 'service_role' } : { sub: who, email: EMAIL[who] }
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify(claims)])
  await db.exec(`set role ${who === 'service' ? 'service_role' : 'authenticated'}`)
  try {
    return (await db.query<T>(query, params)).rows
  } finally {
    await db.exec('reset role')
  }
}
const one = async <T,>(who: string, query: string, params: unknown[] = []) => (await as<{ r: T }>(who, query, params))[0].r
const fails = async (who: string, query: string, params: unknown[] = []) => {
  try {
    await as(who, query, params)
  } catch (e) {
    return (e as Error).message
  }
  return null
}
const planning = (who: string) => one<boolean>(who, 'select public.is_planning_account() as r')

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid);
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
    grant usage on schema auth to anon, authenticated, service_role; grant execute on all functions in schema auth to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    grant usage on schema public to anon, authenticated, service_role;
    create function public.is_planning_account() returns boolean language sql stable set search_path = '' as $$
      select coalesce(auth.jwt() ->> 'email', '') = 'eccmplanning@eccm-liturgy.invalid' $$;
    insert into auth.users values ${Object.entries(EMAIL).map(([id, e]) => `('${id}', '${e}')`).join(', ')};
    insert into auth.sessions (user_id) values ('${SECOND}'), ('${SECOND}'), ('${PLANNING}');
  `)
  for (const f of ['20261217130000_member_unavailability.sql', '20261224090000_admin_console.sql']) await db.exec(sql(f))
  await db.exec(`insert into public.workspace_admins values ('${ADMIN}', 'admin@example.org')`)
  await db.exec(sql('20261226090000_profiles_accounts_media.sql'))
}, 60_000)
afterAll(() => db.close())

describe('login accounts', () => {
  it('keeps the shared planning account working, now as a managed account', async () => {
    expect(await planning(PLANNING)).toBe(true)
    const reg = await one<{ workspace: { email: string; active: boolean }[] }>('service', 'select public.account_registry() as r')
    expect(reg.workspace).toEqual([expect.objectContaining({ email: 'eccmplanning@eccm-liturgy.invalid', active: true })])
  })

  it('gives an added workspace account access only while it is active', async () => {
    expect(await planning(SECOND)).toBe(false)
    await as('service', `select public.account_upsert('${SECOND}', 'youth@eccm-liturgy.invalid', 'workspace', true, 'admin@example.org')`)
    expect(await planning(SECOND)).toBe(true)
    await as('service', `select public.account_upsert('${SECOND}', 'youth@eccm-liturgy.invalid', 'workspace', false, 'admin@example.org')`)
    expect(await planning(SECOND)).toBe(false)
  })

  it('can deactivate the shared account too', async () => {
    await as('service', `select public.account_upsert('${PLANNING}', 'eccmplanning@eccm-liturgy.invalid', 'workspace', false, 'admin@example.org')`)
    expect(await planning(PLANNING)).toBe(false)
    await as('service', `select public.account_upsert('${PLANNING}', 'eccmplanning@eccm-liturgy.invalid', 'workspace', true, 'admin@example.org')`)
    expect(await planning(PLANNING)).toBe(true)
  })

  it('never lets an unlisted account or an administrator use the workspace', async () => {
    expect(await planning(OTHER)).toBe(false)
    expect(await planning(ADMIN)).toBe(false)
  })

  it('refuses to deactivate the last active administrator', async () => {
    expect(await fails('service', `select public.account_upsert('${ADMIN}', 'admin@example.org', 'admin', false, 'x')`)).toMatch(/last active administrator/)
    await as('service', `select public.account_upsert('${ADMIN2}', 'admin2@example.org', 'admin', true, 'x')`)
    await as('service', `select public.account_upsert('${ADMIN2}', 'admin2@example.org', 'admin', false, 'x')`)
    expect(await one<boolean>(ADMIN2, 'select public.is_workspace_admin() as r')).toBe(false)
    expect(await fails(ADMIN2, 'select public.admin_guard()')).toMatch(/Administrator access required/)
  })

  it('revokes sessions and keeps account functions server-only', async () => {
    expect(await one<number>('service', `select public.account_revoke_sessions('${SECOND}') as r`)).toBe(2)
    expect((await db.query<{ n: number }>(`select count(*)::int as n from auth.sessions`)).rows[0].n).toBe(1)
    for (const f of [`public.account_registry()`, `public.account_revoke_sessions('${PLANNING}')`, `public.account_upsert('${OTHER}', 'x', 'admin', true, 'x')`])
      expect(await fails(ADMIN, `select ${f}`)).toMatch(/permission denied/)
  })
})

describe('planner profiles', () => {
  it('starts with the names that were hardcoded, in order', async () => {
    const rows = await as<{ display_name: string }>(PLANNING, 'select display_name from public.planner_profiles order by display_order')
    expect(rows.map((r) => r.display_name)).toEqual([...EDITOR_NAMES])
  })

  it('is readable by the workspace and administrators only', async () => {
    expect(await as(OTHER, 'select * from public.planner_profiles')).toEqual([])
    expect((await as(ADMIN, 'select * from public.planner_profiles')).length).toBe(12)
    expect(await fails(PLANNING, `update public.planner_profiles set display_name = 'X'`)).toMatch(/permission denied/)
  })

  it('lets administrators add, rename, deactivate and reorder, with an audit trail', async () => {
    const p = await one<{ id: string; name: string }>(ADMIN, `select public.admin_save_planner('{"name":"  Ate   Grace "}'::jsonb) as r`)
    expect(p.name).toBe('Ate Grace')
    expect(await fails(ADMIN, `select public.admin_save_planner('{"name":"jervil"}'::jsonb)`)).toMatch(/already exists/)
    expect(await fails(ADMIN, `select public.admin_save_planner('{"name":"Other"}'::jsonb)`)).toMatch(/reserved/)
    expect(await fails(PLANNING, `select public.admin_save_planner('{"name":"Sneaky"}'::jsonb)`)).toMatch(/Administrator access required/)
    await as(ADMIN, `select public.admin_save_planner($1::jsonb)`, [JSON.stringify({ id: p.id, name: 'Ate Grace', active: false })])
    const ids = (await as<{ id: string }>(ADMIN, 'select id from public.planner_profiles order by display_order desc')).map((r) => r.id)
    await as(ADMIN, 'select public.admin_reorder_planners($1::uuid[])', [ids])
    expect((await as<{ display_name: string }>(ADMIN, 'select display_name from public.planner_profiles order by display_order limit 1'))[0].display_name).toBe('Ate Grace')
    const actions = (await as<{ action: string }>(ADMIN, `select action from public.workspace_admin_audit_log where action like 'planner.%' order by id`)).map((r) => r.action)
    expect(actions).toEqual(['planner.create', 'planner.deactivate', 'planner.reorder'])
  })

  it('records pictures under the planner’s own folder and returns the replaced one', async () => {
    const id = (await as<{ id: string }>(ADMIN, `select id from public.planner_profiles where display_name = 'Jervil'`))[0].id
    expect(await one<string | null>(ADMIN, 'select public.admin_set_planner_avatar($1, $2) as r', [id, `${id}/a1.webp`])).toBeNull()
    expect(await one<string | null>(ADMIN, 'select public.admin_set_planner_avatar($1, $2) as r', [id, `${id}/b2.webp`])).toBe(`${id}/a1.webp`)
    expect(await fails(ADMIN, 'select public.admin_set_planner_avatar($1, $2)', [id, `${ADMIN}/x.webp`])).toMatch(/Invalid picture path/)
    expect(await fails(ADMIN, 'select public.admin_set_planner_avatar($1, $2)', [id, `${id}/../../x.webp`])).toMatch(/check constraint|Invalid/)
    expect(await one<string | null>(ADMIN, 'select public.admin_set_planner_avatar($1, null) as r', [id])).toBe(`${id}/b2.webp`)
  })
})

describe('preferred recordings', () => {
  it('are shared by the workspace and accept only a YouTube video ID', async () => {
    await as(PLANNING, `insert into public.song_recordings (song_key, song_title, video_id, video_title) values ('AMAZING GRACE', 'Amazing Grace', 'dQw4w9WgXcQ', 'Amazing Grace (Live)')`)
    expect(await as(PLANNING, 'select video_id from public.song_recordings')).toEqual([{ video_id: 'dQw4w9WgXcQ' }])
    expect(await fails(PLANNING, `insert into public.song_recordings (song_key, song_title, video_id) values ('X', 'X', 'https://evil')`)).toMatch(/check constraint/)
    expect(await fails(OTHER, `insert into public.song_recordings (song_key, song_title, video_id) values ('Y', 'Y', 'dQw4w9WgXcQ')`)).toMatch(/row-level security/)
    expect(await as(OTHER, 'select * from public.song_recordings')).toEqual([])
  })
})

describe('the migration', () => {
  it('can run again without duplicating anything', async () => {
    await db.exec(sql('20261226090000_profiles_accounts_media.sql'))
    expect((await db.query<{ n: number }>('select count(*)::int as n from public.planner_profiles')).rows[0].n).toBe(13)
    expect((await db.query<{ n: number }>('select count(*)::int as n from public.workspace_accounts')).rows[0].n).toBe(2)
  })
})
