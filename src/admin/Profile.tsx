import { ArrowLeft, Pencil } from 'lucide-react'
import { useMemo, useState } from 'react'
import { computeProfile, formatDate, LOV_ROLE_NAME, ROLE_NAME } from '../../shared/assignmentHistory'
import { secondaryButton } from '../components/ActionButtons'
import { MonthChart } from './charts'
import { goAdmin, useAdmin } from './context'
import { periodRange, PERIODS, type PeriodId } from './period'
import { VolunteerDialog } from './Volunteers'

export function ProfilePage({ id }: { id: string }) {
  const { volunteers, history, today } = useAdmin()
  const [period, setPeriod] = useState<PeriodId>('all')
  const [custom, setCustom] = useState({ from: '', to: '' })
  const [editing, setEditing] = useState(false)
  const range = useMemo(() => periodRange(period, today, custom), [period, today, custom])
  const profile = useMemo(() => (history && volunteers ? computeProfile(history, volunteers, id, range.from, range.to, today) : null), [history, volunteers, id, range, today])
  const v = volunteers?.find((x) => x.id === id)

  if (!v) return <div className="admin-page"><p className="admin-empty">This person is not in the volunteer list.</p></div>
  const roles = v.roles.filter((r) => r.active)
  return (
    <div className="admin-page">
      <button type="button" className="admin-back" onClick={() => goAdmin({ page: 'volunteers' })}><ArrowLeft aria-hidden="true" size={15} /> Volunteer Management</button>
      <header className="admin-profile-head">
        <div>
          <h2>{v.name}</h2>
          <p>
            <span className={'admin-status' + (v.active ? ' is-on' : '')}>{v.active ? 'Active' : 'Inactive'}</span>
            {roles.map((r) => <span key={r.role} className="admin-tag">{LOV_ROLE_NAME[r.role]}{r.from ? ` · eligible from ${formatDate(r.from)}` : ''}</span>)}
            {!roles.length && <span className="admin-muted">No current role</span>}
          </p>
          {v.aliases.length > 0 && <p className="admin-muted">Historical names: “{v.aliases.map((a) => a.alias).join('”, “')}”</p>}
        </div>
        <div className="admin-actions">
          <label><span className="sr-only">Period</span>
            <select value={period} onChange={(e) => setPeriod(e.target.value as PeriodId)}>{PERIODS.map(([pid, text]) => <option key={pid} value={pid}>{text}</option>)}</select>
          </label>
          {period === 'custom' && (
            <>
              <input type="date" aria-label="From" value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} />
              <input type="date" aria-label="To" value={custom.to} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} />
            </>
          )}
          <button type="button" className={secondaryButton} onClick={() => setEditing(true)}><Pencil aria-hidden="true" size={15} /> Edit</button>
        </div>
      </header>

      {!history ? <p className="admin-empty">Assignment history is not available right now.</p> : profile && (
        <>
          <section className="admin-cards" aria-label="Assignment summary">
            <Stat label="Total role assignments" value={profile.total} />
            <Stat label="Scripture/Creed Reader" value={profile.byRole.scripture_reader} />
            <Stat label="Service Leader" value={profile.byRole.service_leader} />
            <Stat label="Unique Sundays" value={profile.uniqueSundays} note={profile.total > profile.uniqueSundays ? 'Both roles on some Sundays' : undefined} />
            <Stat label="This year" value={profile.thisYear} />
            <Stat label="This month" value={profile.thisMonth} />
            <Stat label="Upcoming" value={profile.upcoming.length} />
          </section>
          <dl className="admin-stats admin-card">
            <div><dt>First recorded</dt><dd className="is-text">{profile.first ? formatDate(profile.first) : '—'}</dd></div>
            <div><dt>Most recent</dt><dd className="is-text">{profile.last ? formatDate(profile.last) : '—'}</dd></div>
            <div><dt>Next scheduled</dt><dd className="is-text">{profile.next ? formatDate(profile.next) : '—'}</dd></div>
            <div><dt>Weeks since last</dt><dd>{profile.weeksSince ?? '—'}</dd></div>
          </dl>
          <section className="admin-card">
            <div className="admin-card-head"><h2>Monthly assignments</h2></div>
            <MonthChart
              months={profile.monthly.map((m) => ({ ...m, unfilledReader: 0, unfilledLeader: 0, future: m.month > today.slice(0, 7) }))}
              show={{ reader: true, leader: true, unfilled: false }}
              onMonth={(month) => goAdmin({ page: 'assignments', month, volunteer: id })}
            />
          </section>
          <section className="admin-card">
            <div className="admin-card-head"><h2>Assignment history</h2></div>
            {profile.assignments.length ? (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead><tr><th scope="col">Service date</th><th scope="col">Role</th><th scope="col">As written in the spreadsheet</th><th scope="col">Status</th></tr></thead>
                  <tbody>
                    {[...profile.assignments].reverse().map((a) => (
                      <tr key={a.date + a.role}><td>{formatDate(a.date)}</td><td>{ROLE_NAME[a.role]}</td><td>{a.raw}</td><td>{a.upcoming ? 'Upcoming' : 'Historical'}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="admin-empty">No assignments in this period.</p>}
          </section>
        </>
      )}
      {editing && <VolunteerDialog volunteer={v} onClose={() => setEditing(false)} />}
    </div>
  )
}

function Stat({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="admin-stat-card">
      <span className="admin-stat-label">{label}</span>
      <strong className="tabular-nums">{value}</strong>
      {note && <span className="admin-stat-note">{note}</span>}
    </div>
  )
}
