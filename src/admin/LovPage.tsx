import { ArrowDown, ArrowUp, GripVertical, Lock, Pencil, Plus, Search, UserMinus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { computeStats, formatDate, LOV_ROLE_NAME, LOV_ROLES, type LovRole, type Volunteer } from '../../shared/assignmentHistory'
import { GUEST_PREACHER, LISTS } from '../config/assignments'
import { primaryButton, secondaryButton } from '../components/ActionButtons'
import { Activity } from '../components/Skeleton'
import { adminHref, goAdmin, useAdmin } from './context'
import { fetchSongs, loadAuditDetail, reorderRole, saveVolunteer, type AuditDetail } from './data'
import { when } from './tone'
import { Pill } from './ui'
import { VolunteerDialog } from './Volunteers'

const ROLE_LIST: Record<LovRole, string> = {
  service_leader: 'Liturgy Planning · Service Leader', scripture_reader: 'Liturgy Planning · Scripture Reader and Creed Reader (one field)',
  preacher: 'Liturgy Planning · Preacher (Guest Preacher stays last)', music_lead: 'Liturgy Planning · Music Leader',
  pastoral_prayer: 'Liturgy Planning · Pastoral Prayer', communion_fencing: 'Liturgy Planning · Communion Fencing', exhortation: 'Liturgy Planning · CPP Exhortation',
}
const FIXED = ['creed', 'themes', 'kids-food', 'worship'] as const
type Category = LovRole | (typeof FIXED)[number]
const FIXED_NAME: Record<(typeof FIXED)[number], string> = { creed: 'Creed', themes: 'Song themes', 'kids-food': 'Kids Ministry food', worship: 'Worship assignments' }

const roleOf = (v: Volunteer, role: LovRole) => v.roles.find((r) => r.role === role)
const shown = (v: Volunteer, role: LovRole) => roleOf(v, role)?.label || v.name
const orderOf = (v: Volunteer, role: LovRole) => roleOf(v, role)?.order ?? v.order

/** LOV Management: every person dropdown on the shared volunteer identity, plus the fixed and external lists explained. */
export function LovPage({ list }: { list?: string }) {
  const admin = useAdmin()
  const volunteers = admin.volunteers!
  const cat = (LOV_ROLES as readonly string[]).includes(list ?? '') || (FIXED as readonly string[]).includes(list ?? '') ? (list as Category) : 'service_leader'
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<'active' | 'inactive' | 'all'>('active')
  const [editing, setEditing] = useState<Volunteer | 'new' | null>(null)
  const [confirm, setConfirm] = useState<Volunteer | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState('')
  const [audit, setAudit] = useState<AuditDetail[] | null>(null)
  const [themes, setThemes] = useState<{ theme: string; songs: number }[] | null>(null)
  const drag = useRef<string | null>(null)

  useEffect(() => {
    let live = true
    loadAuditDetail().then((a) => live && setAudit(a), () => live && setAudit([]))
    return () => {
      live = false
    }
  }, [admin.audit])
  useEffect(() => {
    if (cat !== 'themes') return
    let live = true
    fetchSongs().then((s) => {
      if (!live) return
      const m = new Map<string, number>()
      for (const song of s.songs) for (const t of song.themes ?? []) m.set(t, (m.get(t) ?? 0) + 1)
      setThemes([...m.entries()].map(([theme, songs]) => ({ theme, songs })).sort((a, b) => b.songs - a.songs))
    }, () => live && setThemes([]))
    return () => {
      live = false
    }
  }, [cat])

  const usage = useMemo(() => (admin.history ? computeStats(admin.history, volunteers, { from: null, to: null, role: 'all', scope: 'all' }, admin.today) : null), [admin.history, volunteers, admin.today])
  const role = (LOV_ROLES as readonly string[]).includes(cat) ? (cat as LovRole) : null
  const members = role ? volunteers.filter((v) => roleOf(v, role)).sort((a, b) => orderOf(a, role) - orderOf(b, role) || shown(a, role).localeCompare(shown(b, role))) : []
  const listed = role ? members.filter((v) => roleOf(v, role)!.active && v.active) : []
  const rows = role ? members
    .filter((v) => (status === 'all' ? true : status === 'active' ? roleOf(v, role)!.active && v.active : !(roleOf(v, role)!.active && v.active)))
    .filter((v) => !q.trim() || shown(v, role).toLowerCase().includes(q.trim().toLowerCase())) : []

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
      await admin.reloadVolunteers()
      await admin.reloadAudit()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const move = (id: string, to: number) => role && act(async () => {
    const ids = listed.map((v) => v.id).filter((x) => x !== id)
    ids.splice(Math.max(0, Math.min(ids.length, to)), 0, id)
    await reorderRole(role, ids)
  })
  const setRole = (v: Volunteer, active: boolean) => role && act(() => saveVolunteer({
    id: v.id, name: v.name, active: v.active, order: v.order, notes: v.notes ?? '',
    roles: [{ role, active, from: roleOf(v, role)?.from ?? null, until: roleOf(v, role)?.until ?? null, label: roleOf(v, role)?.label ?? null }],
  }))
  const roleUsage = (v: Volunteer) => {
    if (!usage || (role !== 'service_leader' && role !== 'scripture_reader')) return null
    const p = usage.people.find((x) => x.volunteerId === v.id)
    return role === 'service_leader' ? p?.leader ?? 0 : p?.reader ?? 0
  }
  const history = (audit ?? []).filter((a) => role && (a.target === role || JSON.stringify(a.updated ?? '').includes(`"role": "${role}"`) || JSON.stringify(a.updated ?? '').includes(`"role":"${role}"`))).slice(0, 12)

  return (
    <div className="admin-page admin-lov">
      <nav className="admin-lov-side" aria-label="Lists">
        <p className="admin-side-kicker">People</p>
        {LOV_ROLES.map((r) => (
          <a key={r} href={adminHref({ page: 'lovs', list: r })} aria-current={cat === r ? 'page' : undefined} onClick={(e) => { e.preventDefault(); goAdmin({ page: 'lovs', list: r }) }}>
            <span>{LOV_ROLE_NAME[r]}</span>
            <span className="admin-count">{volunteers.filter((v) => v.active && roleOf(v, r)?.active).length}</span>
          </a>
        ))}
        <p className="admin-side-kicker">Fixed or managed elsewhere</p>
        {FIXED.map((f) => (
          <a key={f} href={adminHref({ page: 'lovs', list: f })} aria-current={cat === f ? 'page' : undefined} onClick={(e) => { e.preventDefault(); goAdmin({ page: 'lovs', list: f }) }}>
            <span>{FIXED_NAME[f]}</span><Lock aria-hidden="true" size={13} />
          </a>
        ))}
      </nav>

      <label className="admin-lov-picker">
        <span className="sr-only">List</span>
        <select value={cat} onChange={(e) => goAdmin({ page: 'lovs', list: e.target.value })}>
          <optgroup label="People">{LOV_ROLES.map((r) => <option key={r} value={r}>{LOV_ROLE_NAME[r]}</option>)}</optgroup>
          <optgroup label="Fixed or managed elsewhere">{FIXED.map((f) => <option key={f} value={f}>{FIXED_NAME[f]}</option>)}</optgroup>
        </select>
      </label>
      <div className="admin-lov-main">
        {role ? (
          <>
            <header className="admin-lov-head">
              <div>
                <h2>{LOV_ROLE_NAME[role]}</h2>
                <p className="admin-muted">{ROLE_LIST[role]}. {listed.length} in the dropdown. Changes reach Liturgy Planning within minutes, without a redeploy.</p>
              </div>
              <div className="admin-actions">
                <button type="button" className={primaryButton} onClick={() => setEditing('new')}><Plus aria-hidden="true" size={15} /> New Person</button>
              </div>
            </header>
            <div className="admin-toolbar">
              <label className="admin-search"><Search aria-hidden="true" size={15} /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search this list" aria-label="Search this list" /></label>
              <label><span className="sr-only">Status</span>
                <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}><option value="active">In the dropdown</option><option value="inactive">Removed or inactive</option><option value="all">All</option></select>
              </label>
              <label className="admin-add-existing"><span className="sr-only">Add an existing person</span>
                <select value={adding} onChange={(e) => setAdding(e.target.value)}>
                  <option value="">Add an existing person…</option>
                  {volunteers.filter((v) => !roleOf(v, role)?.active).sort((a, b) => a.name.localeCompare(b.name)).map((v) => <option key={v.id} value={v.id}>{v.name}{v.active ? '' : ' (inactive)'}</option>)}
                </select>
              </label>
              <button type="button" className={secondaryButton} disabled={!adding || busy} onClick={() => { const v = volunteers.find((x) => x.id === adding); if (v) { setAdding(''); void setRole(v, true) } }}>Add</button>
            </div>
            {error && <p role="alert" className="admin-banner is-error">{error}</p>}
            <ol className="admin-lov-list" aria-label={`${LOV_ROLE_NAME[role]} values in dropdown order`}>
              {rows.map((v) => {
                const on = roleOf(v, role)!.active && v.active
                const index = listed.findIndex((x) => x.id === v.id)
                const u = roleUsage(v)
                return (
                  <li key={v.id} className={on ? undefined : 'is-off'} draggable={on && !busy}
                    onDragStart={() => (drag.current = v.id)} onDragOver={(e) => on && e.preventDefault()}
                    onDrop={(e) => { e.preventDefault(); if (drag.current && drag.current !== v.id && on) void move(drag.current, index); drag.current = null }}>
                    <span className="admin-grip" aria-hidden="true">{on ? <GripVertical size={15} /> : null}</span>
                    <div className="admin-lov-name">
                      <strong>{shown(v, role)}</strong>
                      {roleOf(v, role)?.label && <span className="admin-muted"> · {v.name}</span>}
                      <span className="admin-muted admin-lov-meta">
                        {on ? <Pill tone="ok">In dropdown</Pill> : <Pill tone="muted">{v.active ? 'Removed from this list' : 'Person inactive'}</Pill>}
                        {[
                          roleOf(v, role)?.from ? `Eligible from ${formatDate(roleOf(v, role)!.from!)}` : null,
                          u !== null ? `${u} scheduled in the Service Planning sheet` : null,
                          roleOf(v, role)?.updatedAt ? `Changed ${when(roleOf(v, role)!.updatedAt)}` : null,
                        ].filter(Boolean).join(' · ')}
                      </span>
                    </div>
                    <div className="admin-row-actions">
                      {on && <button type="button" className="admin-icon-btn" disabled={busy || index === 0} onClick={() => void move(v.id, index - 1)} aria-label={`Move ${shown(v, role)} up`}><ArrowUp size={15} /></button>}
                      {on && <button type="button" className="admin-icon-btn" disabled={busy || index === listed.length - 1} onClick={() => void move(v.id, index + 1)} aria-label={`Move ${shown(v, role)} down`}><ArrowDown size={15} /></button>}
                      <button type="button" className="admin-icon-btn" onClick={() => setEditing(v)} aria-label={`Edit ${v.name}`}><Pencil size={15} /></button>
                      {on
                        ? <button type="button" className="admin-icon-btn" disabled={busy} onClick={() => setConfirm(v)} aria-label={`Remove ${shown(v, role)} from ${LOV_ROLE_NAME[role]}`}><UserMinus size={15} /></button>
                        : v.active && <button type="button" className={secondaryButton} disabled={busy} onClick={() => void setRole(v, true)}>Add back</button>}
                    </div>
                  </li>
                )
              })}
              {role === 'preacher' && status !== 'inactive' && <li className="is-fixed"><span className="admin-grip" /><div className="admin-lov-name"><strong>{GUEST_PREACHER}</strong><span className="admin-muted admin-lov-meta"><Pill tone="muted">Fixed</Pill> Always last; asks for the guest’s name.</span></div></li>}
            </ol>
            {!rows.length && <p className="admin-empty">No one matches.</p>}
            {busy && <p role="status" className="admin-muted"><Activity /> Saving…</p>}
            <h3 className="admin-subhead">History of this list</h3>
            {audit === null ? <p className="admin-muted"><Activity /> Loading…</p> : history.length ? (
              <ul className="admin-activity">{history.map((a) => <li key={a.id}><span>{a.action.replace('volunteer.', 'Person ').replace('lov.reorder', 'Order changed')}{a.target && a.target !== role ? ` · ${a.target}` : ''}</span><span className="admin-muted">{a.admin_label} · {when(a.at)}</span></li>)}</ul>
            ) : <p className="admin-empty">No changes recorded for this list yet.</p>}
          </>
        ) : (
          <FixedList cat={cat as (typeof FIXED)[number]} themes={themes} />
        )}
      </div>

      {editing && <VolunteerDialog key={editing === 'new' ? 'new' : editing.id} volunteer={editing === 'new' ? null : editing} presetRole={editing === 'new' ? role ?? undefined : undefined} onClose={() => setEditing(null)} />}
      {confirm && role && (
        <ConfirmDialog
          title={`Remove from ${LOV_ROLE_NAME[role]}?`}
          body={`${shown(confirm, role)} will no longer appear in the ${LOV_ROLE_NAME[role]} dropdown. Saved liturgies keep their names, and you can add them back later.`}
          action="Remove"
          onCancel={() => setConfirm(null)}
          onConfirm={() => { const v = confirm; setConfirm(null); void setRole(v, false) }}
        />
      )}
    </div>
  )
}

function FixedList({ cat, themes }: { cat: (typeof FIXED)[number]; themes: { theme: string; songs: number }[] | null }) {
  const text: Record<typeof cat, string> = {
    creed: 'Fixed in the app: each creed changes the liturgy’s reading text, so it is a liturgical requirement rather than a configurable value.',
    themes: 'Read from the live SongList spreadsheet, which stays the only source. Edit themes in the spreadsheet; the console shows them read only.',
    'kids-food': 'Kids Ministry food is read from the Kids Ministry workbook’s Fund worksheet, which stays the source of truth. Kids Ministry is not live in ECCM Workspace yet; this list becomes visible there when it is.',
    worship: 'Worship Planning’s leader, instruments and backup singers are typed in freely, not chosen from a list, so there is nothing to manage here.',
  }
  return (
    <>
      <header className="admin-lov-head"><div><h2>{FIXED_NAME[cat]}</h2><p className="admin-muted">{text[cat]}</p></div></header>
      {cat === 'creed' && <ol className="admin-lov-list">{LISTS.creed.map((c) => <li key={c} className="is-fixed"><span className="admin-grip" /><div className="admin-lov-name"><strong>{c}</strong></div></li>)}</ol>}
      {cat === 'themes' && (themes === null ? <p className="admin-muted"><Activity /> Retrieving song themes…</p> : themes.length
        ? <ol className="admin-lov-list">{themes.map((t) => <li key={t.theme} className="is-fixed"><span className="admin-grip" /><div className="admin-lov-name"><strong>{t.theme}</strong><span className="admin-muted"> · {t.songs} songs</span></div></li>)}</ol>
        : <p className="admin-empty">No themes could be read from the SongList.</p>)}
    </>
  )
}

export function ConfirmDialog({ title, body, action, onCancel, onConfirm, children }: { title: string; body: string; action: string; onCancel: () => void; onConfirm: () => void; children?: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => ref.current?.showModal(), [])
  return (
    <dialog ref={ref} className="admin-dialog admin-confirm" onClose={onCancel} aria-labelledby="confirm-title">
      <form method="dialog" onSubmit={(e) => { e.preventDefault(); onConfirm() }}>
        <div className="admin-dialog-body">
          <h2 id="confirm-title">{title}</h2>
          <p className="admin-muted">{body}</p>
          {children}
        </div>
        <footer>
          <button type="button" className={secondaryButton} onClick={() => ref.current?.close()}>Cancel</button>
          <button type="submit" className={primaryButton}>{action}</button>
        </footer>
      </form>
    </dialog>
  )
}
