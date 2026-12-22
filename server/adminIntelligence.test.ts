import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { LISTS } from '../src/config/assignments'

// The real migrations, with Supabase's default grants, auth helpers and stand-in ministry tables.
const sql = (f: string) => readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8')
const ADMIN = '00000000-0000-4000-8000-00000000a001'
const OTHER = '00000000-0000-4000-8000-00000000b002'
const PLANNING = '00000000-0000-4000-8000-00000000c003'
const C1 = 'a'.repeat(64), C2 = 'b'.repeat(64)
let db: PGlite

async function as<T>(who: 'admin' | 'planning' | 'other' | 'service', query: string, params: unknown[] = []): Promise<T[]> {
  const claims = who === 'service' ? { role: 'service_role' } : { sub: { admin: ADMIN, planning: PLANNING, other: OTHER }[who], email: who === 'planning' ? 'eccmplanning@eccm-liturgy.invalid' : `${who}@example.org` }
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify(claims)])
  await db.exec(`set role ${who === 'service' ? 'service_role' : 'authenticated'}`)
  try {
    return (await db.query<T>(query, params)).rows
  } finally {
    await db.exec('reset role')
  }
}
const one = async <T,>(who: Parameters<typeof as>[0], query: string, params: unknown[] = []) => (await as<{ r: T }>(who, query, params))[0].r
const observe = (p: object) => one<{ restricted: boolean }>('service', 'select public.security_observe($1::jsonb) as r', [JSON.stringify({ category: 'authorization', mask: '203.0.113.x', ...p })])

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
    grant usage on schema auth to anon, authenticated, service_role; grant execute on all functions in schema auth to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    grant usage on schema public to anon, authenticated, service_role;
    create function public.is_planning_account() returns boolean language sql stable set search_path = '' as $$
      select coalesce(auth.jwt() ->> 'email', '') = 'eccmplanning@eccm-liturgy.invalid' $$;
    create table public.liturgies (service_date date, template_id text, songs jsonb, assignments jsonb, sync_status text, last_synced_at timestamptz, version int, created_at timestamptz default now(), updated_at timestamptz default now());
    create table public.liturgy_drafts (service_date date, template_id text, draft_data jsonb, status text, updated_at timestamptz default now());
    create table public.bulletins (service_date date, updated_at timestamptz default now());
    create table public.service_reviews (service_date date, status text, updated_at timestamptz default now());
    create table public.reminders (status text);
    create table public.bulletin_publications (destination text, status text, started_at timestamptz default now());
    insert into auth.users values ('${ADMIN}', 'admin@example.org'), ('${OTHER}', 'other@example.org'), ('${PLANNING}', 'eccmplanning@eccm-liturgy.invalid');
    insert into public.liturgies values ('2026-12-27', 'creed', '{"song1":"Song A","cppSong1":"Song C"}', '{"preacher":"Pastor Mark Casas","cppSong1Mode":"New Song"}', 'synced', now(), 3);
    insert into public.bulletins values ('2026-12-27'); insert into public.reminders values ('pending'), ('approved');
  `)
  for (const f of ['20261217130000_member_unavailability.sql', '20261224090000_admin_console.sql', '20261225090000_admin_intelligence.sql']) await db.exec(sql(f))
  await db.exec(`insert into public.workspace_admins values ('${ADMIN}', 'admin@example.org')`)
}, 60_000)
afterAll(() => db.close())

describe('every person list in the database', () => {
  it('reproduces the lists that shipped in the code, names and order exactly', async () => {
    const lov = await one<Record<string, { name: string }[]>>('planning', 'select public.volunteer_lov() as r')
    for (const key of ['serviceLeader', 'scriptureReader', 'musicLead', 'pastoralPrayer', 'communionFencing', 'exhortation'] as const)
      expect(lov[key].map((p) => p.name), key).toEqual([...LISTS[key]])
    expect(lov.preacher.map((p) => p.name)).toEqual(LISTS.preacher.filter((n) => n !== 'Guest Preacher (Custom)'))
  })

  it('keeps one identity for people in several lists', async () => {
    const rows = await as<{ n: number }>('admin', `select count(*)::int as n from public.workspace_volunteers where display_name = 'Bro. Joshua Valientes'`)
    expect(rows[0].n).toBe(1)
    const roles = await as<{ role: string }>('admin', `select r.role from public.workspace_volunteer_roles r join public.workspace_volunteers v on v.id = r.volunteer_id where v.display_name = 'Bro. Joshua Valientes' order by r.role`)
    expect(roles.map((r) => r.role)).toEqual(['exhortation', 'music_lead', 'scripture_reader'])
  })

  it('can run its seed again without duplicating anyone', async () => {
    const count = async () => (await db.query<{ n: number }>('select (select count(*) from public.workspace_volunteers) + (select count(*) from public.workspace_volunteer_roles) as n')).rows[0].n
    const before = await count()
    const m = sql('20261225090000_admin_intelligence.sql')
    await db.exec(m.slice(m.indexOf('create temporary table lov_seed'), m.indexOf('drop table lov_seed;') + 'drop table lov_seed;'.length))
    expect(await count()).toBe(before)
  })

  it('reorders one list without touching the others', async () => {
    const ids = await as<{ id: string }>('admin', `select v.id from public.workspace_volunteers v join public.workspace_volunteer_roles r on r.volunteer_id = v.id where r.role = 'preacher' order by r.display_order desc`)
    await as('admin', 'select public.admin_reorder_role($1, $2::uuid[])', ['preacher', ids.map((x) => x.id)])
    const lov = await one<Record<string, { name: string }[]>>('planning', 'select public.volunteer_lov() as r')
    expect(lov.preacher.map((p) => p.name)).toEqual(['Pastor Roseman Natunay', 'Pastor Mark Casas', 'Pastor Kim Castardo'])
    expect(lov.pastoralPrayer.map((p) => p.name)).toEqual([...LISTS.pastoralPrayer])
    await expect(as('planning', `select public.admin_reorder_role('preacher', '{}'::uuid[])`)).rejects.toThrow(/Administrator access required/)
  })

  it('adds a role with a per-list label', async () => {
    const [{ id }] = await as<{ id: string }>('admin', `select id from public.workspace_volunteers where display_name = 'Bro. Elbert Lloveras'`)
    await as('admin', 'select public.admin_save_volunteer($1::jsonb)', [JSON.stringify({ id, name: 'Bro. Elbert Lloveras', roles: [{ role: 'music_lead', label: 'Bro. Elbert L.' }] })])
    const lov = await one<Record<string, { name: string }[]>>('planning', 'select public.volunteer_lov() as r')
    expect(lov.musicLead.map((p) => p.name)).toContain('Bro. Elbert L.')
    expect(lov.scriptureReader.map((p) => p.name)).toContain('Bro. Elbert Lloveras')
  })
})

describe('security monitoring', () => {
  it('only the server may record observations', async () => {
    await expect(as('planning', `select public.security_observe('{}'::jsonb)`)).rejects.toThrow(/permission denied/)
    await expect(as('admin', `select public.security_observe('{}'::jsonb)`)).rejects.toThrow(/permission denied/)
  })

  it('aggregates repeated events into one row per client, kind, path and minute', async () => {
    for (let i = 0; i < 3; i++) await observe({ client: C1, kind: 'unauthorized-api', path: '/api/songs', status: 401, signal: 'unauthorized' })
    const rows = await as<{ count: number }>('admin', `select count from public.workspace_security_events where client_key = $1 and kind = 'unauthorized-api'`, [C1])
    expect(rows).toEqual([{ count: 3 }])
  })

  it('raises one incident when a rule trips, without blocking', async () => {
    let result
    for (let i = 0; i < 12; i++) result = await observe({ client: C2, kind: 'unauthorized-api', path: '/api/chords', status: 401, signal: 'unauthorized' })
    expect(result).toEqual({ restricted: false })
    const incidents = await as<{ summary: string; severity: string; events: number }>('admin', `select summary, severity, events from public.workspace_security_incidents where client_key = $1`, [C2])
    expect(incidents).toHaveLength(1)
    expect(incidents[0].summary).toMatch(/Repeated unauthorized requests/)
    const linked = await as<{ n: number }>('admin', `select count(*)::int as n from public.workspace_security_events where client_key = $1 and kind = 'suspected-automation' and incident_id is not null`, [C2])
    expect(linked[0].n).toBe(1)
  })

  it('applies and lifts an administrator restriction, never on the administrator’s own client', async () => {
    await expect(as('admin', 'select public.admin_restrict_client($1, $2, $3, $4, $5)', [C2, '198.51.100.x', 'Probing', 2, C2])).rejects.toThrow(/can't restrict the network you are signed in from/)
    await expect(as('admin', 'select public.admin_restrict_client($1, $2, $3, $4, $5)', [C2, '198.51.100.x', 'Probing', 500, C1])).rejects.toThrow(/between 1 hour and 7 days/)
    await as('admin', 'select public.admin_restrict_client($1, $2, $3, $4, $5)', [C2, '198.51.100.x', 'Probing', 2, C1])
    expect(await observe({ client: C2, signal: 'request' })).toMatchObject({ restricted: true })
    const [{ id }] = await as<{ id: number }>('admin', 'select id from public.workspace_security_restrictions where client_key = $1', [C2])
    await as('admin', 'select public.admin_lift_restriction($1)', [id])
    expect(await observe({ client: C2, signal: 'request' })).toEqual({ restricted: false })
    await expect(as('other', 'select public.admin_restrict_client($1, $2, $3, $4, $5)', [C1, 'x', 'y', 1, C2])).rejects.toThrow(/Administrator access required/)
  })

  it('reviewing an incident marks its events reviewed, audited', async () => {
    const [{ id }] = await as<{ id: number }>('admin', 'select id from public.workspace_security_incidents limit 1')
    await as('admin', 'select public.admin_review_incident($1, $2)', [id, 'acknowledged'])
    expect(await as('admin', 'select status from public.workspace_security_incidents where id = $1', [id])).toEqual([{ status: 'acknowledged' }])
    expect((await as<{ action: string }>('admin', 'select action from public.workspace_admin_audit_log order by id desc limit 1'))[0].action).toBe('security.incident.acknowledged')
  })

  it('keeps every log and counter away from non-administrators', async () => {
    for (const who of ['planning', 'other'] as const)
      for (const t of ['workspace_security_events', 'workspace_security_incidents', 'workspace_security_restrictions', 'workspace_health_checks', 'workspace_sync_events'])
        expect(await as(who, `select * from public.${t}`), `${who} ${t}`).toEqual([])
    await expect(as('planning', 'select * from public.workspace_rate_limit_state')).rejects.toThrow(/permission denied/)
    await expect(as('admin', 'select * from public.workspace_rate_limit_state')).rejects.toThrow(/permission denied/)
    await expect(as('admin', `insert into public.workspace_security_events (bucket, category, kind, client_key, client_mask) values (now(), 'automated', 'x', '${C1}', 'm')`)).rejects.toThrow(/permission denied/)
  })
})

describe('ministry summaries for the console', () => {
  it('summarizes the workspace for administrators only, without Kids Ministry when it is not set up', async () => {
    const s = await one<Record<string, unknown>>('admin', `select public.admin_workspace_summary('2026-12-01', '2026-12-31', '2026-12-27') as r`)
    expect(s).toMatchObject({ liturgies: 1, bulletins: 1, remindersPending: 1, kids: null })
    expect((s.sunday as { bulletin: boolean }).bulletin).toBe(true)
    await expect(as('planning', `select public.admin_workspace_summary(null, null, '2026-12-27')`)).rejects.toThrow(/Administrator access required/)
  })
  it('gives saved liturgies’ songs and CPP types to administrators only', async () => {
    expect(await one('admin', 'select public.admin_song_usage() as r')).toEqual([{ date: '2026-12-27', template: 'creed', songs: { song1: 'Song A', cppSong1: 'Song C' }, modes: { cppSong1Mode: 'New Song', cppSong2Mode: null } }])
    expect(await one('planning', 'select public.admin_song_usage() as r')).toBeNull()
  })
})
