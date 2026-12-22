import { AlertTriangle, ClipboardCopy, Download, ExternalLink, FileText, Link2, Printer, RefreshCw } from 'lucide-react'
import { useMemo, useState } from 'react'
import { ADMIN_ROLES, computeStats, formatDate, ROLE_NAME, type AdminRole, type RoleFilter, type RoleRow, type Scope } from '../../shared/assignmentHistory'
import { primaryButton, secondaryButton } from '../components/ActionButtons'
import { Activity } from '../components/Skeleton'
import { BarList, MonthChart } from './charts'
import { goAdmin, useAdmin } from './context'
import { addAlias } from './data'
import { periodLabel, PERIODS, periodRange, periodSlug, type PeriodId } from './period'
import { download, historyCsv, reportPdf, roleCsv, summaryText } from './report'

type Sort = 'high' | 'low' | 'name' | 'recent' | 'longest'
const SORTS: [Sort, string][] = [['high', 'Most assignments'], ['low', 'Fewest assignments'], ['name', 'Alphabetical'], ['recent', 'Most recent'], ['longest', 'Longest since last']]
const sortRows = (rows: RoleRow[], s: Sort) =>
  [...rows].sort((a, b) =>
    s === 'high' ? b.count - a.count || a.name.localeCompare(b.name)
    : s === 'low' ? a.count - b.count || a.name.localeCompare(b.name)
    : s === 'name' ? a.name.localeCompare(b.name)
    : s === 'recent' ? (b.last ?? '').localeCompare(a.last ?? '')
    : (a.last ?? '').localeCompare(b.last ?? ''))
const time = (iso: string) => new Date(iso).toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const ACTIONS: Record<string, string> = {
  'volunteer.create': 'Added', 'volunteer.update': 'Updated', 'volunteer.activate': 'Activated', 'volunteer.deactivate': 'Deactivated',
  'volunteer.reorder': 'Reordered the lists', 'alias.add': 'Linked a historical name to', 'alias.remove': 'Removed a historical name from',
}

export function Overview() {
  const admin = useAdmin()
  const { volunteers, history, today } = admin
  const [period, setPeriod] = useState<PeriodId>('year')
  const [custom, setCustom] = useState({ from: '', to: '' })
  const [role, setRole] = useState<RoleFilter>('all')
  const [scope, setScope] = useState<Scope>('historical')
  const [sorts, setSorts] = useState<Record<AdminRole, Sort>>({ scripture_reader: 'high', service_leader: 'high' })
  const [tableSort, setTableSort] = useState<{ col: 'name' | 'reader' | 'leader' | 'total' | 'unique' | 'last' | 'next'; dir: 1 | -1 }>({ col: 'total', dir: -1 })
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [withHistory, setWithHistory] = useState(false)

  const range = useMemo(() => periodRange(period, today, custom), [period, today, custom])
  const label = periodLabel(period, range, today)
  const stats = useMemo(
    () => (history && volunteers ? computeStats(history, volunteers, { ...range, role, scope }, today, admin.declarations) : null),
    [history, volunteers, range, role, scope, today, admin.declarations],
  )
  const nameOf = (raw: string | null) => raw ?? ''
  const meta = { period: label, slug: periodSlug(period, range), source: history?.source ?? null, fetchedAt: history?.fetchedAt ?? null }

  const act = async (what: string, fn: () => Promise<void>) => {
    setBusy(what)
    setMessage(null)
    try {
      await fn()
    } catch (e) {
      setMessage((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const status = (
    <div className={'admin-sync' + (admin.historyStale && history ? ' is-stale' : '')} role="status">
      {admin.historyLoading ? (
        <span><Activity /> {history ? 'Synchronizing service records…' : 'Retrieving assignment history…'}</span>
      ) : history ? (
        <span>
          {admin.historyStale ? <AlertTriangle aria-hidden="true" size={14} /> : null}
          {admin.historyStale ? 'May be outdated. Last read ' : 'Read '}{time(history.fetchedAt)} · {history.services.length} services · {history.source.worksheet} worksheet
        </span>
      ) : null}
      {admin.historyError && <span className="admin-sync-error">{admin.historyError}</span>}
      <button type="button" className={secondaryButton} disabled={admin.historyLoading} onClick={() => void admin.refreshHistory(true)}>
        <RefreshCw aria-hidden="true" size={15} /> {admin.historyError ? 'Retry' : 'Refresh Data'}
      </button>
    </div>
  )

  if (!history) {
    return (
      <div className="admin-page">
        {status}
        {admin.historyLoading ? <OverviewSkeleton /> : (
          <div className="admin-card admin-empty-state">
            <AlertTriangle aria-hidden="true" size={20} />
            <h2>Assignment history is not available</h2>
            <p>{admin.historyError ?? 'The Service Planning spreadsheet could not be read.'} No figures are shown rather than showing zeros as if they were real.</p>
          </div>
        )}
      </div>
    )
  }
  if (!stats) return <OverviewSkeleton />
  const s = stats.summary
  const roles = role === 'all' ? ADMIN_ROLES : [role]
  const tableRows = [...stats.people].sort((a, b) => {
    const k = tableSort.col
    const v = (p: typeof a) => (k === 'name' ? p.name : k === 'reader' ? p.reader : k === 'leader' ? p.leader : k === 'total' ? p.total : k === 'unique' ? p.uniqueSundays : k === 'last' ? p.last ?? '' : p.next ?? '')
    const x = v(a), y = v(b)
    return (typeof x === 'number' ? x - (y as number) : String(x).localeCompare(String(y))) * tableSort.dir
  })
  const head = (col: typeof tableSort.col, text: string, numeric = false) => (
    <th scope="col" className={numeric ? 'is-num' : undefined} aria-sort={tableSort.col === col ? (tableSort.dir === 1 ? 'ascending' : 'descending') : undefined}>
      <button type="button" onClick={() => setTableSort((t) => ({ col, dir: t.col === col ? (t.dir === 1 ? -1 : 1) : numeric ? -1 : 1 }))}>{text}</button>
    </th>
  )
  const issues = history.issues
  const unfilledHistorical = stats.services.filter((x) => x.date < today && roles.some((r) => !x.cells[r])).length

  return (
    <div className="admin-page admin-overview">
      <section className="admin-filters" aria-label="Filters">
        <label>
          <span>Period</span>
          <select value={period} onChange={(e) => setPeriod(e.target.value as PeriodId)}>
            {PERIODS.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
          </select>
        </label>
        {period === 'custom' && (
          <>
            <label><span>From</span><input type="date" value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} /></label>
            <label><span>To</span><input type="date" value={custom.to} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} /></label>
          </>
        )}
        <label>
          <span>Role</span>
          <select value={role} onChange={(e) => setRole(e.target.value as RoleFilter)}>
            <option value="all">All Roles</option>
            <option value="scripture_reader">Scripture/Creed Reader</option>
            <option value="service_leader">Service Leader</option>
          </select>
        </label>
        <label>
          <span>Assignments</span>
          <select value={scope} onChange={(e) => setScope(e.target.value as Scope)}>
            <option value="historical">Historical</option>
            <option value="upcoming">Upcoming</option>
            <option value="all">All Scheduled</option>
          </select>
        </label>
      </section>
      <div className="admin-period-row">
        <p className="admin-period"><strong>{label}</strong> · {scope === 'historical' ? 'Historical assignments' : scope === 'upcoming' ? 'Upcoming assignments' : 'All scheduled assignments'} · Asia/Manila</p>
        {status}
      </div>

      <section className="admin-cards" aria-label="Summary">
        <Card label="Scheduled services" value={s.services} note={stats.cancelled.length ? `${stats.cancelled.length} cancelled, not counted` : 'In this period'} />
        <Card label="Scripture/Creed Reader" value={s.reader} note="Assignments" />
        <Card label="Service Leader" value={s.leader} note="Assignments" />
        <Card label="All assignments" value={s.total} note="Both roles" />
        <Card label="Volunteers assigned" value={s.assignedVolunteers} note="Historical participation" />
        <Card label="Active volunteers" value={s.activeVolunteers} note="Current eligibility" />
        <Card label="Eligible, not assigned" value={s.eligibleWithout} note="In this period" />
        <Card label="Unfilled Reader" value={s.unfilledReader} note="Services without one" warn={s.unfilledReader > 0} />
        <Card label="Unfilled Leader" value={s.unfilledLeader} note="Services without one" warn={s.unfilledLeader > 0} />
        <Card label="Upcoming assignments" value={s.upcoming} note="Scheduled, not yet served" />
      </section>

      <section className="admin-two">
        {roles.map((r) => (
          <div key={r} className="admin-card">
            <div className="admin-card-head">
              <h2>{ROLE_NAME[r]} distribution</h2>
              <label className="admin-inline-select">
                <span className="sr-only">Sort {ROLE_NAME[r]}</span>
                <select value={sorts[r]} onChange={(e) => setSorts((x) => ({ ...x, [r]: e.target.value as Sort }))}>
                  {SORTS.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
                </select>
              </label>
            </div>
            <BarList
              tone={r === 'scripture_reader' ? 'reader' : 'leader'}
              caption={`${ROLE_NAME[r]} assignments per person`}
              empty="No assignments in this period."
              rows={sortRows(stats.byRole[r], sorts[r]).map((x) => ({
                key: x.key,
                label: x.name,
                value: x.count,
                muted: !x.eligible,
                badge: !x.volunteerId ? 'Not linked' : x.active === false ? 'Inactive' : undefined,
                detail: `${Math.round(x.pct * 100)}% · last ${x.last ? formatDate(x.last) : 'never'}${x.upcoming ? ` · ${x.upcoming} upcoming` : ''}`,
              }))}
              onSelect={(key) => key.startsWith('raw:') ? document.getElementById('unmatched')?.scrollIntoView({ behavior: 'smooth' }) : goAdmin({ page: 'profile', id: key })}
            />
          </div>
        ))}
      </section>

      <section className="admin-card">
        <div className="admin-card-head"><h2>Monthly assignments</h2><p>Select a month to see its services.</p></div>
        <MonthChart months={stats.monthly} show={{ reader: roles.includes('scripture_reader'), leader: roles.includes('service_leader'), unfilled: true }} onMonth={(month) => goAdmin({ page: 'assignments', month })} />
      </section>

      <section className="admin-two">
        {roles.map((r) => {
          const i = stats.insights[r]
          return (
            <div key={r} className="admin-card">
              <div className="admin-card-head"><h2>{ROLE_NAME[r]} insights</h2></div>
              <dl className="admin-stats">
                <div><dt>Average per eligible</dt><dd>{i.average.toFixed(1)}</dd></div>
                <div><dt>Highest</dt><dd>{i.highest}</dd></div>
                <div><dt>Lowest</dt><dd>{i.lowest}</dd></div>
                <div><dt>Difference</dt><dd>{i.gap}</dd></div>
                <div><dt>No assignment</dt><dd>{i.zero}</dd></div>
                <div><dt>Upcoming</dt><dd>{i.upcoming}</dd></div>
              </dl>
              {i.notes.length ? <ul className="admin-notes">{i.notes.map((n) => <li key={n}>{n}</li>)}</ul> : <p className="admin-muted">Assignments are evenly spread in this period.</p>}
            </div>
          )
        })}
      </section>
      <p className="admin-muted admin-disclaimer">
        These figures describe how assignments are spread across the schedule, not anyone’s commitment or ministry.
        {stats.eligibilityKnown ? '' : ' Eligibility start dates are not set for everyone, so they are treated as eligible for the whole period; set them under Volunteer Management for a fairer comparison.'}
      </p>

      <section className="admin-card">
        <div className="admin-card-head"><h2>Assignment distribution</h2></div>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr>{head('name', 'Volunteer')}{roles.includes('scripture_reader') && head('reader', 'Reader', true)}{roles.includes('service_leader') && head('leader', 'Leader', true)}{head('total', 'Total', true)}{head('unique', 'Unique Sundays', true)}{head('last', 'Last Assigned')}{head('next', 'Next Assignment')}</tr></thead>
            <tbody>
              {tableRows.map((p) => (
                <tr key={p.key}>
                  <th scope="row">
                    {p.volunteerId ? <button type="button" className="admin-link" onClick={() => goAdmin({ page: 'profile', id: p.volunteerId! })}>{p.name}</button> : <span>{p.name} <span className="admin-tag">Not linked</span></span>}
                    {p.active === false && <span className="admin-tag">Inactive</span>}
                  </th>
                  {roles.includes('scripture_reader') && <td className="is-num">{p.reader}</td>}
                  {roles.includes('service_leader') && <td className="is-num">{p.leader}</td>}
                  <td className="is-num">{p.total}</td>
                  <td className="is-num">{p.uniqueSundays}</td>
                  <td>{p.last ? formatDate(p.last) : '—'}</td>
                  <td>{p.next ? formatDate(p.next) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="admin-card">
        <div className="admin-card-head"><h2>Upcoming assignments</h2><a className="admin-link" href={history.source.url} target="_blank" rel="noopener noreferrer">Open spreadsheet <ExternalLink aria-hidden="true" size={13} /></a></div>
        {stats.upcoming.length ? (
          <ul className="admin-upcoming">
            {stats.upcoming.slice(0, 8).map((u) => (
              <li key={u.date}>
                <div className="admin-upcoming-date"><strong>{formatDate(u.date)}</strong><a className="admin-link" href={`${import.meta.env.BASE_URL}?date=${u.date}`} target="_blank" rel="noopener noreferrer">Liturgy Planning</a></div>
                {ADMIN_ROLES.map((r) => (
                  <div key={r} className="admin-upcoming-role">
                    <span className="admin-muted">{ROLE_NAME[r]}</span>
                    <span>{u.cells[r].name ?? <em>Unfilled</em>}</span>
                    {u.cells[r].warnings.map((w) => <span key={w} className="admin-tag is-warn"><AlertTriangle aria-hidden="true" size={11} /> {w}</span>)}
                  </div>
                ))}
              </li>
            ))}
          </ul>
        ) : <p className="admin-empty">No upcoming services in the schedule.</p>}
      </section>

      <section className="admin-card" id="unmatched">
        <div className="admin-card-head"><h2>Data quality</h2></div>
        <dl className="admin-stats">
          <div><dt>Unmatched names</dt><dd>{stats.unmatched.length}</dd></div>
          <div><dt>Invalid or out-of-order dates</dt><dd>{issues.filter((x) => x.kind === 'invalid-date' || x.kind === 'out-of-order').length}</dd></div>
          <div><dt>Duplicate dates</dt><dd>{issues.filter((x) => x.kind === 'duplicate-date').length}</dd></div>
          <div><dt>Unfilled historical services</dt><dd>{unfilledHistorical}</dd></div>
          <div><dt>Last successful read</dt><dd className="is-text">{time(history.fetchedAt)}</dd></div>
        </dl>
        {issues.length > 0 && <ul className="admin-notes">{issues.map((x) => <li key={x.kind + x.column}>Column {x.column}: {x.message}</li>)}</ul>}
        <h3 className="admin-subhead">Unmatched Historical Names</h3>
        <p className="admin-muted">Names in the spreadsheet that aren’t linked to a person yet. Link a name only when you are sure it is the same person; leave it unmatched otherwise. The spreadsheet is never changed.</p>
        {stats.unmatched.length ? (
          <ul className="admin-unmatched">
            {stats.unmatched.map((u) => <Unmatched key={u.normalized} u={u} onLink={(id) => act('link-' + u.normalized, async () => { await addAlias(id, u.raw); await admin.reloadVolunteers(); await admin.reloadAudit() })} busy={busy === 'link-' + u.normalized} />)}
          </ul>
        ) : <p className="admin-empty">Every name in the schedule is linked to a person.</p>}
      </section>

      <section className="admin-card">
        <div className="admin-card-head"><h2>Reports</h2><p>Reports follow the filters above.</p></div>
        <div className="admin-actions">
          <button type="button" className={secondaryButton} onClick={() => act('copy', async () => { await navigator.clipboard.writeText(summaryText(stats, meta)); setMessage('Assignment summary copied.') })}><ClipboardCopy aria-hidden="true" size={15} /> Copy Assignment Summary</button>
          <button type="button" className={secondaryButton} onClick={() => download(`ECCM-Scripture-Reader-Assignments-${meta.slug}.csv`, roleCsv(stats, 'scripture_reader'))}><Download aria-hidden="true" size={15} /> Reader CSV</button>
          <button type="button" className={secondaryButton} onClick={() => download(`ECCM-Service-Leader-Assignments-${meta.slug}.csv`, roleCsv(stats, 'service_leader'))}><Download aria-hidden="true" size={15} /> Leader CSV</button>
          <button type="button" className={secondaryButton} onClick={() => download(`ECCM-Assignment-History-${meta.slug}.csv`, historyCsv(stats, nameOf))}><Download aria-hidden="true" size={15} /> History CSV</button>
          <button type="button" className={primaryButton} disabled={busy === 'pdf'} onClick={() => act('pdf', async () => download(`ECCM-Assignment-Report-${meta.slug}.pdf`, await reportPdf(stats, { ...meta, generated: new Date() }, withHistory, nameOf)))}>
            {busy === 'pdf' ? <Activity /> : <FileText aria-hidden="true" size={15} />} {busy === 'pdf' ? 'Preparing your report…' : 'Download PDF Report'}
          </button>
          <button type="button" className={secondaryButton} onClick={() => window.print()}><Printer aria-hidden="true" size={15} /> Print Report</button>
          <label className="admin-check"><input type="checkbox" checked={withHistory} onChange={(e) => setWithHistory(e.target.checked)} /> Include assignment history in the PDF</label>
        </div>
        {message && <p role="status" className="admin-muted">{message}</p>}
      </section>

      <section className="admin-card">
        <div className="admin-card-head"><h2>Recent administrative activity</h2></div>
        {admin.audit.length ? (
          <ul className="admin-activity">
            {admin.audit.map((a) => <li key={a.id}><span>{ACTIONS[a.action] ?? a.action} {a.target ? <strong>{a.target}</strong> : null}</span><span className="admin-muted">{a.admin_label} · {time(a.at)}</span></li>)}
          </ul>
        ) : <p className="admin-empty">No changes yet.</p>}
      </section>
    </div>
  )
}

function Card({ label, value, note, warn }: { label: string; value: number; note: string; warn?: boolean }) {
  return (
    <div className={'admin-stat-card' + (warn ? ' is-warn' : '')}>
      <span className="admin-stat-label">{label}</span>
      <strong className="tabular-nums">{value}</strong>
      <span className="admin-stat-note">{note}</span>
    </div>
  )
}

function Unmatched({ u, onLink, busy }: { u: { raw: string; dates: { date: string; role: AdminRole }[]; suggestion: { id: string; reason: string } | null }; onLink: (id: string) => void; busy: boolean }) {
  const { volunteers } = useAdmin()
  const [pick, setPick] = useState(u.suggestion?.id ?? '')
  const shown = u.dates.slice(0, 4).map((d) => `${formatDate(d.date)} (${d.role === 'scripture_reader' ? 'Reader' : 'Leader'})`).join(', ')
  return (
    <li>
      <div>
        <strong>“{u.raw}”</strong> <span className="admin-muted">· {u.dates.length} {u.dates.length === 1 ? 'time' : 'times'}</span>
        <p className="admin-muted">{shown}{u.dates.length > 4 ? ` and ${u.dates.length - 4} more` : ''}</p>
      </div>
      <div className="admin-unmatched-link">
        <label>
          <span className="sr-only">Person for “{u.raw}”</span>
          <select value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">Choose a person…</option>
            {volunteers?.map((v) => <option key={v.id} value={v.id}>{v.name}{v.id === u.suggestion?.id ? ` — suggested (${u.suggestion.reason.toLowerCase()})` : ''}</option>)}
          </select>
        </label>
        <button type="button" className={secondaryButton} disabled={!pick || busy} onClick={() => onLink(pick)}>{busy ? <Activity /> : <Link2 aria-hidden="true" size={14} />} Link</button>
      </div>
    </li>
  )
}

function OverviewSkeleton() {
  return (
    <div className="admin-page" aria-busy="true">
      <p role="status" className="admin-muted"><Activity /> Analyzing assignment distribution…</p>
      <div className="admin-cards">{Array.from({ length: 10 }, (_, i) => <div key={i} className="admin-stat-card is-skeleton" />)}</div>
      <div className="admin-two"><div className="admin-card is-skeleton" style={{ height: 260 }} /><div className="admin-card is-skeleton" style={{ height: 260 }} /></div>
    </div>
  )
}
