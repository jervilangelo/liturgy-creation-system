import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

// The real migrations in an in-process Postgres, with Supabase's auth helpers and its default
// grants (every new public table and function is granted to anon and authenticated), so these
// tests prove the RLS and revokes hold rather than relying on missing grants.
const sql = (f: string) => readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8')
const ADMIN = '00000000-0000-4000-8000-00000000a001'
const OTHER = '00000000-0000-4000-8000-00000000b002'
const PLANNING = '00000000-0000-4000-8000-00000000c003'
let db: PGlite

async function as<T>(who: 'admin' | 'planning' | 'other' | 'anon', query: string, params: unknown[] = []): Promise<T[]> {
  const claims = who === 'anon' ? {} : { sub: { admin: ADMIN, planning: PLANNING, other: OTHER }[who], email: who === 'planning' ? 'eccmplanning@eccm-liturgy.invalid' : `${who}@example.org` }
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify(claims)])
  await db.exec(`set role ${who === 'anon' ? 'anon' : 'authenticated'}`)
  try {
    return (await db.query<T>(query, params)).rows
  } finally {
    await db.exec('reset role')
  }
}
const one = async <T,>(who: Parameters<typeof as>[0], query: string, params: unknown[] = []) => (await as<{ r: T }>(who, query, params))[0].r

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
    grant usage on schema auth to anon, authenticated; grant execute on all functions in schema auth to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    grant usage on schema public to anon, authenticated;
    create function public.is_planning_account() returns boolean language sql stable set search_path = '' as $$
      select coalesce(auth.jwt() ->> 'email', '') = 'eccmplanning@eccm-liturgy.invalid' $$;
    insert into auth.users values ('${ADMIN}', 'admin@example.org'), ('${OTHER}', 'other@example.org'), ('${PLANNING}', 'eccmplanning@eccm-liturgy.invalid');
  `)
  await db.exec(sql('20261217130000_member_unavailability.sql'))
  await db.exec(sql('20261224090000_admin_console.sql'))
  await db.exec(`insert into public.workspace_admins values ('${ADMIN}', 'admin@example.org')`)
}, 60_000)
afterAll(() => db.close())

describe('admin console migration', () => {
  it('seeds the existing lists in their dropdown order', async () => {
    const lov = await one<{ serviceLeader: { name: string }[]; scriptureReader: { name: string }[] }>('planning', 'select public.volunteer_lov() as r')
    expect(lov.serviceLeader.map((p) => p.name)).toEqual(['Bro. Eder Gayondato', 'Deacon John Paul Tolin', 'Deacon Angelo Kabigting', 'Pastor Roseman Natunay', 'Pastor Mark Casas'])
    expect(lov.scriptureReader.map((p) => p.name)).toEqual(['Bro. Jervil Angelo De Leon', 'Bro. Joshua Valientes', 'Bro. Abbey Chavez', 'Bro. Elbert Lloveras'])
  })

  it('can run again without duplicating anyone', async () => {
    const before = (await db.query<{ n: number }>('select count(*)::int as n from public.workspace_volunteer_roles')).rows[0].n
    const seed = sql('20261224090000_admin_console.sql').slice(sql('20261224090000_admin_console.sql').indexOf('create temporary table admin_console_seed'))
    await db.exec(seed)
    expect((await db.query<{ n: number }>('select count(*)::int as n from public.workspace_volunteer_roles')).rows[0].n).toBe(before)
  })

  it('gives the planning account the active lists only, never notes or the audit log', async () => {
    for (const q of ['select * from public.workspace_volunteers', 'select * from public.workspace_admin_audit_log', 'select * from public.workspace_volunteer_aliases'])
      expect(await as('planning', q)).toEqual([])
    await expect(as('planning', `select public.admin_save_volunteer('{"name":"Bro. Test"}'::jsonb)`)).rejects.toThrow(/Administrator access required/)
    await expect(as('planning', `insert into public.workspace_volunteers (display_name) values ('Bro. Direct')`)).rejects.toThrow(/permission denied/)
    await expect(as('planning', `update public.workspace_volunteers set active = false`)).rejects.toThrow(/permission denied/)
  })

  it('refuses everything to anonymous users and to signed-in non-admins', async () => {
    await expect(as('anon', 'select public.volunteer_lov()')).rejects.toThrow(/permission denied/)
    await expect(as('other', 'select public.volunteer_lov()')).rejects.toThrow(/not allowed/)
    await expect(as('other', `select public.admin_set_volunteer_active(gen_random_uuid(), false)`)).rejects.toThrow(/Administrator access required/)
    expect(await as('other', 'select * from public.workspace_admins')).toEqual([])
    await expect(as('other', `insert into public.workspace_admins values ('${OTHER}', 'me')`)).rejects.toThrow(/permission denied/)
  })

  it('lets an administrator add a person with both roles, audited', async () => {
    const p = await one<{ id: string; roles: { role: string }[] }>('admin', `select public.admin_save_volunteer($1::jsonb) as r`, [JSON.stringify({ name: '  Bro.  Juan Dela Cruz ', roles: [{ role: 'scripture_reader' }, { role: 'service_leader', from: '2027-01-01' }] })])
    expect(p.roles.map((r) => r.role)).toEqual(['scripture_reader', 'service_leader'])
    const lov = await one<{ serviceLeader: { name: string; from: string }[]; scriptureReader: { name: string }[] }>('planning', 'select public.volunteer_lov() as r')
    expect(lov.scriptureReader.map((x) => x.name)).toContain('Bro. Juan Dela Cruz')
    expect(lov.serviceLeader.find((x) => x.name === 'Bro. Juan Dela Cruz')?.from).toBe('2027-01-01')
    const audit = await as<{ action: string; admin_label: string }>('admin', `select action, admin_label from public.workspace_admin_audit_log order by id desc limit 1`)
    expect(audit[0]).toEqual({ action: 'volunteer.create', admin_label: 'admin@example.org' })
    await expect(as('admin', `select public.admin_save_volunteer('{"name":"bro. juan dela cruz"}'::jsonb)`)).rejects.toThrow(/already listed/)
  })

  it('deactivating hides a person from the lists, keeps them, and can be undone', async () => {
    const [{ id }] = await as<{ id: string }>('admin', `select id from public.workspace_volunteers where display_name = 'Bro. Elbert Lloveras'`)
    await as('admin', 'select public.admin_set_volunteer_active($1, false)', [id])
    let lov = await one<{ scriptureReader: { name: string }[] }>('planning', 'select public.volunteer_lov() as r')
    expect(lov.scriptureReader.map((x) => x.name)).not.toContain('Bro. Elbert Lloveras')
    expect(await as('admin', `select 1 from public.workspace_volunteers where id = $1`, [id])).toHaveLength(1)
    await as('admin', 'select public.admin_set_volunteer_active($1, true)', [id])
    lov = await one('planning', 'select public.volunteer_lov() as r')
    expect(lov.scriptureReader.map((x) => x.name)).toContain('Bro. Elbert Lloveras')
  })

  it('removing one role keeps the other', async () => {
    const [{ id }] = await as<{ id: string }>('admin', `select id from public.workspace_volunteers where display_name = 'Bro. Juan Dela Cruz'`)
    await as('admin', `select public.admin_save_volunteer($1::jsonb)`, [JSON.stringify({ id, name: 'Bro. Juan Dela Cruz', roles: [{ role: 'service_leader', active: false }] })])
    const lov = await one<{ serviceLeader: { name: string }[]; scriptureReader: { name: string }[] }>('planning', 'select public.volunteer_lov() as r')
    expect(lov.serviceLeader.map((x) => x.name)).not.toContain('Bro. Juan Dela Cruz')
    expect(lov.scriptureReader.map((x) => x.name)).toContain('Bro. Juan Dela Cruz')
  })

  it('a rename keeps the old name as an alias and moves declared unavailability', async () => {
    await db.exec(`insert into public.member_unavailability (member, start_date, end_date) values ('Bro. Abbey Chavez', '2027-02-01', '2027-02-14')`)
    const [{ id }] = await as<{ id: string }>('admin', `select id from public.workspace_volunteers where display_name = 'Bro. Abbey Chavez'`)
    await as('admin', `select public.admin_save_volunteer($1::jsonb)`, [JSON.stringify({ id, name: 'Bro. Abbey Chavez Jr.' })])
    expect(await as('admin', `select alias from public.workspace_volunteer_aliases where volunteer_id = $1`, [id])).toEqual([{ alias: 'Bro. Abbey Chavez' }])
    expect((await db.query(`select member from public.member_unavailability`)).rows).toEqual([{ member: 'Bro. Abbey Chavez Jr.' }])
  })

  it('an alias belongs to one person only, normalized', async () => {
    const ids = await as<{ id: string; display_name: string }>('admin', `select id, display_name from public.workspace_volunteers where display_name in ('Pastor Mark Casas', 'Bro. Eder Gayondato')`)
    const mark = ids.find((x) => x.display_name === 'Pastor Mark Casas')!.id
    const eder = ids.find((x) => x.display_name === 'Bro. Eder Gayondato')!.id
    const row = await one<{ normalized: string }>('admin', `select public.admin_add_alias($1, 'Ptr.  Mark') as r`, [mark])
    expect(row.normalized).toBe('ptr mark')
    await expect(as('admin', `select public.admin_add_alias($1, 'ptr mark')`, [eder])).rejects.toThrow(/already belongs to Pastor Mark Casas/)
    await expect(as('admin', `select public.admin_add_alias($1, 'Pastor Mark Casas')`, [eder])).rejects.toThrow(/current name of Pastor Mark Casas/)
    await expect(as('admin', `select public.admin_save_volunteer('{"name":"Ptr Mark"}'::jsonb)`)).rejects.toThrow(/historical name of another person/)
  })

  it('administrators can read declared unavailability, other accounts still cannot', async () => {
    expect((await as('admin', 'select member from public.member_unavailability')).length).toBeGreaterThan(0)
    expect(await as('other', 'select member from public.member_unavailability')).toEqual([])
    await expect(as('admin', "delete from public.member_unavailability")).resolves.toEqual([])
    expect((await db.query('select count(*)::int as n from public.member_unavailability')).rows[0]).toEqual({ n: 1 })
  })

  it('reordering changes the dropdown order', async () => {
    const leaders = await as<{ id: string }>('admin', `select v.id from public.workspace_volunteers v join public.workspace_volunteer_roles r on r.volunteer_id = v.id and r.role = 'service_leader' and r.active order by v.display_order desc`)
    await as('admin', 'select public.admin_reorder_volunteers($1::uuid[])', [leaders.map((x) => x.id)])
    const lov = await one<{ serviceLeader: { name: string }[] }>('planning', 'select public.volunteer_lov() as r')
    expect(lov.serviceLeader[0].name).toBe('Pastor Mark Casas')
  })
})
