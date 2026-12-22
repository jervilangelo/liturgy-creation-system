import { CalendarRange, Pencil, Plus, Power, Search, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { computeStats, formatDate, LOV_ROLE_NAME, LOV_ROLES, type LovRole, type Volunteer } from '../../shared/assignmentHistory'
import { primaryButton, secondaryButton } from '../components/ActionButtons'
import { Activity } from '../components/Skeleton'
import { goAdmin, useAdmin } from './context'
import { addAlias, removeAlias, saveVolunteer, setVolunteerActive, type VolunteerInput } from './data'

type SortKey = 'order' | 'name' | 'reader' | 'leader' | 'last'
const roleTag = (r: LovRole) => LOV_ROLE_NAME[r]

/** Per-person totals over the whole schedule, for the list and the dialog. */
function useTotals() {
  const { history, volunteers, today } = useAdmin()
  return useMemo(() => {
    if (!history || !volunteers) return null
    const s = computeStats(history, volunteers, { from: null, to: null, role: 'all', scope: 'all' }, today)
    return new Map(s.people.filter((p) => p.volunteerId).map((p) => [p.volunteerId!, p]))
  }, [history, volunteers, today])
}

export function VolunteersPage() {
  const admin = useAdmin()
  const volunteers = admin.volunteers!
  const totals = useTotals()
  const [q, setQ] = useState('')
  const [role, setRole] = useState<'all' | LovRole | 'none'>('all')
  const [status, setStatus] = useState<'active' | 'inactive' | 'all'>('active')
  const [sort, setSort] = useState<SortKey>('order')
  const [editing, setEditing] = useState<Volunteer | 'new' | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const rows = volunteers
    .filter((v) => (status === 'all' ? true : status === 'active' ? v.active : !v.active))
    .filter((v) => {
      const roles = v.roles.filter((r) => r.active).map((r) => r.role)
      return role === 'all' ? true : role === 'none' ? roles.length === 0 : roles.includes(role)
    })
    .filter((v) => !q.trim() || (v.name + ' ' + v.aliases.map((a) => a.alias).join(' ')).toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => {
      const ta = totals?.get(a.id), tb = totals?.get(b.id)
      return sort === 'name' ? a.name.localeCompare(b.name)
        : sort === 'reader' ? (tb?.reader ?? 0) - (ta?.reader ?? 0)
        : sort === 'leader' ? (tb?.leader ?? 0) - (ta?.leader ?? 0)
        : sort === 'last' ? (tb?.last ?? '').localeCompare(ta?.last ?? '')
        : a.order - b.order || a.name.localeCompare(b.name)
    })

  const toggle = async (v: Volunteer) => {
    setBusy(v.id)
    setError(null)
    try {
      await setVolunteerActive(v.id, !v.active)
      await admin.reloadVolunteers()
      await admin.reloadAudit()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="admin-page">
      <div className="admin-toolbar">
        <label className="admin-search">
          <Search aria-hidden="true" size={15} />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people or historical names" aria-label="Search volunteers" />
        </label>
        <label><span className="sr-only">Role</span>
          <select value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
            <option value="all">All roles</option>
            {LOV_ROLES.map((r) => <option key={r} value={r}>{LOV_ROLE_NAME[r]}</option>)}
            <option value="none">No current role</option>
          </select>
        </label>
        <label><span className="sr-only">Status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="all">Active and inactive</option>
          </select>
        </label>
        <label><span className="sr-only">Sort</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
            <option value="order">Dropdown order</option>
            <option value="name">Name</option>
            <option value="reader">Most Reader assignments</option>
            <option value="leader">Most Leader assignments</option>
            <option value="last">Most recently assigned</option>
          </select>
        </label>
        <button type="button" className={primaryButton} onClick={() => setEditing('new')}><Plus aria-hidden="true" size={16} /> Add Person</button>
      </div>
      <p className="admin-muted">Changes appear in Liturgy Planning’s Service Leader and Scripture/Creed Reader lists within minutes, without a redeploy. Deactivating keeps a person’s history.</p>
      {error && <p role="alert" className="admin-banner is-error">{error}</p>}

      <div className="admin-card admin-flush">
        <table className="admin-table admin-people">
          <thead>
            <tr><th scope="col">Name</th><th scope="col">Eligible roles</th><th scope="col">Status</th><th scope="col" className="is-num">Reader</th><th scope="col" className="is-num">Leader</th><th scope="col">Last assigned</th><th scope="col">Next</th><th scope="col"><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody>
            {rows.map((v) => {
              const t = totals?.get(v.id)
              const roles = v.roles.filter((r) => r.active)
              return (
                <tr key={v.id} className={v.active ? undefined : 'is-inactive'}>
                  <th scope="row" data-label="Name">
                    <button type="button" className="admin-link" onClick={() => goAdmin({ page: 'profile', id: v.id })}>{v.name}</button>
                    {v.aliases.length > 0 && <span className="admin-muted admin-aliases">Also “{v.aliases.map((a) => a.alias).join('”, “')}”</span>}
                  </th>
                  <td data-label="Roles">{roles.length ? roles.map((r) => <span key={r.role} className="admin-tag">{roleTag(r.role)}{r.from ? ` from ${formatDate(r.from)}` : ''}</span>) : <span className="admin-muted">None</span>}</td>
                  <td data-label="Status"><span className={'admin-status' + (v.active ? ' is-on' : '')}>{v.active ? 'Active' : 'Inactive'}</span></td>
                  <td data-label="Reader" className="is-num">{totals ? t?.reader ?? 0 : '—'}</td>
                  <td data-label="Leader" className="is-num">{totals ? t?.leader ?? 0 : '—'}</td>
                  <td data-label="Last assigned">{t?.last ? formatDate(t.last) : '—'}</td>
                  <td data-label="Next">{t?.next ? formatDate(t.next) : '—'}</td>
                  <td className="admin-row-actions">
                    <button type="button" className="admin-icon-btn" onClick={() => setEditing(v)} aria-label={`Edit ${v.name}`} title="Edit"><Pencil size={15} /></button>
                    <button type="button" className="admin-icon-btn" onClick={() => goAdmin({ page: 'assignments', volunteer: v.id })} aria-label={`Assignment history for ${v.name}`} title="Assignment history"><CalendarRange size={15} /></button>
                    <button type="button" className="admin-icon-btn" disabled={busy === v.id} onClick={() => void toggle(v)} aria-label={`${v.active ? 'Deactivate' : 'Activate'} ${v.name}`} title={v.active ? 'Deactivate' : 'Activate'}>{busy === v.id ? <Activity /> : <Power size={15} />}</button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {!rows.length && <p className="admin-empty">No one matches these filters.</p>}
      </div>
      {editing && <VolunteerDialog key={editing === 'new' ? 'new' : editing.id} volunteer={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

export function VolunteerDialog({ volunteer, onClose, presetRole }: { volunteer: Volunteer | null; onClose: () => void; presetRole?: LovRole }) {
  const admin = useAdmin()
  const ref = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState(volunteer?.name ?? '')
  const [active, setActive] = useState(volunteer?.active ?? true)
  const [order, setOrder] = useState(String(volunteer?.order ?? ''))
  const [notes, setNotes] = useState(volunteer?.notes ?? '')
  const [roles, setRoles] = useState(() =>
    Object.fromEntries(LOV_ROLES.map((r) => {
      const s = volunteer?.roles.find((x) => x.role === r)
      return [r, { on: !!s?.active || (!volunteer && r === presetRole), from: s?.from ?? '', until: s?.until ?? '', label: s?.label ?? '' }]
    })) as Record<LovRole, { on: boolean; from: string; until: string; label: string }>,
  )
  const [aliases, setAliases] = useState(volunteer?.aliases ?? [])
  const [newAlias, setNewAlias] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])

  const save = async () => {
    if (!name.trim()) return setError('Enter the person’s display name.')
    setSaving(true)
    setError(null)
    try {
      const input: VolunteerInput = {
        id: volunteer?.id,
        name,
        active,
        order: order.trim() ? Number(order) : undefined,
        notes,
        roles: LOV_ROLES.filter((r) => roles[r].on || volunteer?.roles.some((x) => x.role === r)).map((r) => ({ role: r, active: roles[r].on, from: roles[r].from || null, until: roles[r].until || null, label: roles[r].label.trim() || null })),
      }
      const saved = (await saveVolunteer(input)) as { id: string }
      if (!volunteer && newAlias.trim()) await addAlias(saved.id, newAlias)
      await admin.reloadVolunteers()
      await admin.reloadAudit()
      onClose()
    } catch (e) {
      setError((e as Error).message)
      setSaving(false)
    }
  }
  const addOne = async () => {
    if (!volunteer || !newAlias.trim()) return
    setError(null)
    try {
      const row = (await addAlias(volunteer.id, newAlias)) as { id: string; alias: string; normalized: string }
      setAliases((a) => [...a.filter((x) => x.id !== row.id), row])
      setNewAlias('')
      await admin.reloadVolunteers()
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const removeOne = async (id: string) => {
    setError(null)
    try {
      await removeAlias(id)
      setAliases((a) => a.filter((x) => x.id !== id))
      await admin.reloadVolunteers()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <dialog ref={ref} className="admin-dialog" onClose={onClose} aria-labelledby="volunteer-title">
      <form method="dialog" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <header>
          <h2 id="volunteer-title">{volunteer ? 'Edit Person' : 'Add Person'}</h2>
          <button type="button" className="admin-icon-btn" aria-label="Close" onClick={() => ref.current?.close()}><X size={16} /></button>
        </header>
        <div className="admin-dialog-body">
          <label className="admin-field">
            <span>Full display name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="Bro. Juan Dela Cruz" autoFocus required />
            <small>Shown in Liturgy Planning exactly as written, with the title, unless a list below shows it differently. Saved liturgies keep the name they were saved with.</small>
          </label>
          <fieldset className="admin-field">
            <legend>Eligible roles</legend>
            {LOV_ROLES.map((r) => (
              <div key={r} className="admin-role-row">
                <label className="admin-check"><input type="checkbox" checked={roles[r].on} onChange={(e) => setRoles((x) => ({ ...x, [r]: { ...x[r], on: e.target.checked } }))} /> {LOV_ROLE_NAME[r]}</label>
                {roles[r].on && (
                  <div className="admin-role-extra">
                    <label className="admin-date">
                      <span>Eligible from</span>
                      <input type="date" value={roles[r].from} onChange={(e) => setRoles((x) => ({ ...x, [r]: { ...x[r], from: e.target.value } }))} />
                    </label>
                    <label className="admin-date">
                      <span>Shown as</span>
                      <input value={roles[r].label} onChange={(e) => setRoles((x) => ({ ...x, [r]: { ...x[r], label: e.target.value } }))} placeholder={name || 'Display name'} maxLength={120} aria-label={`How ${LOV_ROLE_NAME[r]} shows this person`} />
                    </label>
                  </div>
                )}
              </div>
            ))}
          </fieldset>
          <div className="admin-field-row">
            <label className="admin-check"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Active</label>
            <label className="admin-field admin-order">
              <span>Dropdown order</span>
              <input type="number" inputMode="numeric" value={order} onChange={(e) => setOrder(e.target.value)} placeholder="Last" />
            </label>
          </div>
          <div className="admin-field">
            <span className="admin-field-label">Historical names in the spreadsheet</span>
            {aliases.length > 0 && (
              <ul className="admin-alias-list">
                {aliases.map((a) => <li key={a.id}>“{a.alias}”{volunteer && <button type="button" className="admin-icon-btn" aria-label={`Remove “${a.alias}”`} onClick={() => void removeOne(a.id)}><X size={13} /></button>}</li>)}
              </ul>
            )}
            <div className="admin-alias-add">
              <input value={newAlias} onChange={(e) => setNewAlias(e.target.value)} placeholder="e.g. Ptr. Mark" aria-label="Historical name" />
              {volunteer && <button type="button" className={secondaryButton} disabled={!newAlias.trim()} onClick={() => void addOne()}>Add</button>}
            </div>
            <small>Each historical name belongs to one person only.</small>
          </div>
          <label className="admin-field">
            <span>Administrative notes (optional)</span>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} rows={3} />
            <small>Visible to administrators only. Never shown in Liturgy Planning or reports.</small>
          </label>
          {error && <p role="alert" className="admin-banner is-error">{error}</p>}
        </div>
        <footer>
          <button type="button" className={secondaryButton} onClick={() => ref.current?.close()}>Cancel</button>
          <button type="submit" className={primaryButton} disabled={saving}>{saving ? <Activity /> : null} {volunteer ? 'Save Changes' : 'Add Person'}</button>
        </footer>
      </form>
    </dialog>
  )
}
