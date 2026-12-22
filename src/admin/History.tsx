import { ExternalLink } from 'lucide-react'
import { useMemo, useState } from 'react'
import { ADMIN_ROLES, buildMatcher, formatDate, ROLE_NAME, type AdminRole } from '../../shared/assignmentHistory'
import { secondaryButton } from '../components/ActionButtons'
import { useAdmin } from './context'

const PAGE = 25
const monthName = (m: string) => new Date(m + '-01T00:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })

/** The schedule as read from the spreadsheet: read only, searchable, paged. */
export function HistoryPage({ month: initialMonth, volunteer: initialVolunteer }: { month?: string; volunteer?: string }) {
  const { history, volunteers, today } = useAdmin()
  const [q, setQ] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [year, setYear] = useState('')
  const [month, setMonth] = useState(initialMonth ?? '')
  const [person, setPerson] = useState(initialVolunteer ?? '')
  const [role, setRole] = useState<'all' | AdminRole>('all')
  const [filled, setFilled] = useState<'all' | 'assigned' | 'unassigned'>('all')
  const [scope, setScope] = useState<'all' | 'historical' | 'upcoming'>('all')
  const [cancelled, setCancelled] = useState(true)
  const [desc, setDesc] = useState(true)
  const [page, setPage] = useState(0)
  const match = useMemo(() => buildMatcher(volunteers ?? []), [volunteers])
  const nameOf = (raw: string | null) => (raw ? volunteers?.find((v) => v.id === match(raw))?.name ?? null : null)

  const all = useMemo(() => history?.services ?? [], [history])
  const years = [...new Set(all.map((s) => s.date.slice(0, 4)))]
  const months = [...new Set(all.map((s) => s.date.slice(0, 7)))]
  const roles = role === 'all' ? ADMIN_ROLES : [role]
  const rows = all
    .filter((s) => (!from || s.date >= from) && (!to || s.date <= to) && (!year || s.date.startsWith(year)) && (!month || s.date.startsWith(month)))
    .filter((s) => scope === 'all' || (scope === 'upcoming' ? s.date >= today : s.date < today))
    .filter((s) => cancelled || !s.cancelled)
    .filter((s) => !person || roles.some((r) => s.cells[r] && match(s.cells[r]!) === person))
    .filter((s) => filled === 'all' || (filled === 'assigned' ? roles.every((r) => s.cells[r]) : !s.cancelled && roles.some((r) => !s.cells[r])))
    .filter((s) => !q.trim() || roles.some((r) => (s.cells[r] ?? '').toLowerCase().includes(q.trim().toLowerCase()) || (nameOf(s.cells[r]) ?? '').toLowerCase().includes(q.trim().toLowerCase())))
    .sort((a, b) => (desc ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)))
  const pages = Math.max(1, Math.ceil(rows.length / PAGE))
  const shown = rows.slice(page * PAGE, page * PAGE + PAGE)
  const reset = () => setPage(0)

  if (!history) return <div className="admin-page"><p className="admin-empty">Assignment history is not available right now.</p></div>
  const cell = (raw: string | null, cancelledService: boolean) => {
    if (!raw) return cancelledService ? <span className="admin-muted">—</span> : <em className="admin-unfilled">Unfilled</em>
    const n = nameOf(raw)
    return <span>{n ?? raw}{!n && <span className="admin-tag">Not linked</span>}{n && n !== raw && <span className="admin-muted admin-raw"> “{raw}”</span>}</span>
  }
  return (
    <div className="admin-page">
      <section className="admin-filters" aria-label="Filters">
        <label className="admin-search-field"><span>Search</span><input type="search" value={q} onChange={(e) => { setQ(e.target.value); reset() }} placeholder="Name as written or linked" /></label>
        <label><span>From</span><input type="date" value={from} onChange={(e) => { setFrom(e.target.value); reset() }} /></label>
        <label><span>To</span><input type="date" value={to} onChange={(e) => { setTo(e.target.value); reset() }} /></label>
        <label><span>Year</span><select value={year} onChange={(e) => { setYear(e.target.value); reset() }}><option value="">Any</option>{years.map((y) => <option key={y}>{y}</option>)}</select></label>
        <label><span>Month</span><select value={month} onChange={(e) => { setMonth(e.target.value); reset() }}><option value="">Any</option>{months.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}</select></label>
        <label><span>Volunteer</span><select value={person} onChange={(e) => { setPerson(e.target.value); reset() }}><option value="">Anyone</option>{volunteers?.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
        <label><span>Role</span><select value={role} onChange={(e) => { setRole(e.target.value as typeof role); reset() }}><option value="all">Both roles</option><option value="scripture_reader">Scripture/Creed Reader</option><option value="service_leader">Service Leader</option></select></label>
        <label><span>Filled</span><select value={filled} onChange={(e) => { setFilled(e.target.value as typeof filled); reset() }}><option value="all">Any</option><option value="assigned">Assigned</option><option value="unassigned">Unassigned</option></select></label>
        <label><span>Services</span><select value={scope} onChange={(e) => { setScope(e.target.value as typeof scope); reset() }}><option value="all">Historical and upcoming</option><option value="historical">Historical</option><option value="upcoming">Upcoming</option></select></label>
        <label className="admin-check"><input type="checkbox" checked={cancelled} onChange={(e) => { setCancelled(e.target.checked); reset() }} /> Show cancelled</label>
      </section>
      <div className="admin-period-row">
        <p className="admin-period">{rows.length} {rows.length === 1 ? 'service' : 'services'} · read only</p>
        <a className="admin-link" href={history.source.url} target="_blank" rel="noopener noreferrer">Open the Service Planning spreadsheet <ExternalLink aria-hidden="true" size={13} /></a>
      </div>
      <div className="admin-card admin-flush">
        <div className="admin-table-wrap">
          <table className="admin-table admin-history">
            <thead>
              <tr>
                <th scope="col" aria-sort={desc ? 'descending' : 'ascending'}><button type="button" onClick={() => setDesc((d) => !d)}>Service date</button></th>
                {roles.map((r) => <th key={r} scope="col">{ROLE_NAME[r]}</th>)}
                <th scope="col">Status</th>
                <th scope="col"><span className="sr-only">Links</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((s) => (
                <tr key={s.date} className={s.cancelled ? 'is-inactive' : undefined}>
                  <th scope="row" data-label="Date">{formatDate(s.date)} <span className="admin-muted">· column {s.column}</span></th>
                  {roles.map((r) => <td key={r} data-label={ROLE_NAME[r]}>{cell(s.cells[r], s.cancelled)}</td>)}
                  <td data-label="Status">{s.cancelled ? <span className="admin-tag">Cancelled</span> : s.date >= today ? <span className="admin-tag is-upcoming">Upcoming</span> : 'Historical'}</td>
                  <td><a className="admin-link" href={`${import.meta.env.BASE_URL}?date=${s.date}`} target="_blank" rel="noopener noreferrer">Liturgy</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && <p className="admin-empty">No services match these filters.</p>}
      </div>
      {pages > 1 && (
        <nav className="admin-pager" aria-label="Pages">
          <button type="button" className={secondaryButton} disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</button>
          <span>Page {page + 1} of {pages}</span>
          <button type="button" className={secondaryButton} disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)}>Next</button>
        </nav>
      )}
    </div>
  )
}
