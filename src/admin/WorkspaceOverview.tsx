import { AlertTriangle, ClipboardCopy, Download, Printer, RefreshCw } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { computeStats, formatDate, toCsv } from '../../shared/assignmentHistory'
import { secondaryButton } from '../components/ActionButtons'
import { Activity } from '../components/Skeleton'
import { upcomingSunday } from '../utils/dateUtils'
import { goAdmin, useAdmin, type AdminView } from './context'
import { fetchSongs, loadSummary, type SongsPayload, type WorkspaceSummary } from './data'
import { OVERVIEW_PERIODS as PERIODS, overviewLabel, overviewRange as range, type OverviewPeriod } from './period'
import { READY_TEXT, readiness, type ReadyStatus } from './readiness'
import { songStats } from './songs'
import { download } from './report'
import { when, type Tone } from './tone'
import { Pill, Section, Segmented, StatCard } from './ui'

const METRICS = [['liturgies', 'Finalized liturgies'], ['bulletins', 'Saved bulletins'], ['reviews', 'Service reviews'], ['assignments', 'Volunteer assignments']] as const
type Metric = (typeof METRICS)[number][0]
const READY_TONE: Record<ReadyStatus, Tone> = { ready: 'ok', progress: 'info', attention: 'warn', na: 'muted', unknown: 'muted' }


export function WorkspaceOverview() {
  const admin = useAdmin()
  const { today, history, volunteers } = admin
  const [period, setPeriod] = useState<OverviewPeriod>('month')
  const [custom, setCustom] = useState({ from: '', to: '' })
  const [metrics, setMetrics] = useState<Set<Metric>>(new Set(['liturgies', 'bulletins', 'assignments']))
  const [summary, setSummary] = useState<WorkspaceSummary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [songs, setSongs] = useState<SongsPayload | null>(null)
  const [songsChecked, setSongsChecked] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const r = useMemo(() => range(period, today, custom), [period, today, custom])
  const sunday = useMemo(() => upcomingSunday(), [])

  useEffect(() => {
    let live = true
    loadSummary(r.from, r.to, sunday).then((s) => { if (live) { setSummary(s); setError(null) } }, (e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [r, sunday, attempt])
  useEffect(() => {
    let live = true
    fetchSongs().then((s) => live && setSongs(s), () => {}).finally(() => live && setSongsChecked(true))
    return () => {
      live = false
    }
  }, [])

  const assignments = useMemo(() => (history && volunteers ? computeStats(history, volunteers, { ...r, role: 'all', scope: 'all' }, today, admin.declarations) : null), [history, volunteers, r, today, admin.declarations])
  const allUpcoming = useMemo(() => (history && volunteers ? computeStats(history, volunteers, { from: null, to: null, role: 'all', scope: 'upcoming' }, today, admin.declarations) : null), [history, volunteers, today, admin.declarations])
  const missingChords = useMemo(() => (songs?.chords ? songStats(songs.songs, [], songs.chords, { from: null, to: null }, today).library.missingChords : null), [songs, today])
  const ready = summary ? readiness(sunday, summary.sunday, history?.services.find((s) => s.date === sunday), songs?.chords ?? null, songsChecked) : null

  if (error && !summary) return <div className="admin-page"><div className="admin-card admin-empty-state"><AlertTriangle aria-hidden="true" size={20} /><h2>Workspace figures could not be loaded</h2><p>{error}</p><button type="button" className={secondaryButton} onClick={() => setAttempt((n) => n + 1)}>Try Again</button></div></div>
  if (!summary) return <div className="admin-page" aria-busy="true"><p role="status" className="admin-muted"><Activity /> Gathering workspace insights…</p><div className="admin-cards">{Array.from({ length: 12 }, (_, i) => <div key={i} className="admin-stat-card is-skeleton" />)}</div></div>

  const unfilledUpcoming = allUpcoming ? allUpcoming.upcoming.reduce((n, u) => n + Object.values(u.cells).filter((c) => !c.raw).length, 0) : null
  const go = (view: AdminView) => () => goAdmin(view)
  const missingSongChords = ready?.items.find((i) => i.id === 'chords' && i.status === 'attention')
  const attention: { text: string; to: AdminView; tone: Tone }[] = []
  for (const u of allUpcoming?.upcoming ?? []) for (const [, c] of Object.entries(u.cells)) for (const w of c.warnings) attention.push({ text: `${formatDate(u.date)}: ${c.name ?? 'assignment'} — ${w}`, to: { page: 'analytics' }, tone: w === 'Unfilled' ? 'warn' : 'bad' })
  if (ready?.items.find((i) => i.id === 'liturgy')?.status !== 'ready') attention.push({ text: `The liturgy for ${formatDate(sunday)} is not finalized`, to: { page: 'overview' }, tone: 'warn' })
  if (missingSongChords) attention.push({ text: `Chord PDFs missing for ${formatDate(sunday)}: ${missingSongChords.detail.replace('Missing for ', '')}`, to: { page: 'songs' }, tone: 'warn' })
  if (!summary.sunday.bulletin) attention.push({ text: `No bulletin saved for ${formatDate(sunday)}`, to: { page: 'overview' }, tone: 'info' })
  if (summary.syncAttention) attention.push({ text: `${summary.syncAttention} saved ${summary.syncAttention === 1 ? 'liturgy needs' : 'liturgies need'} Last Sung attention`, to: { page: 'health' }, tone: 'bad' })
  if (summary.publishFailed) attention.push({ text: `${summary.publishFailed} bulletin publishing ${summary.publishFailed === 1 ? 'attempt' : 'attempts'} failed in this period`, to: { page: 'health' }, tone: 'bad' })
  if (summary.remindersPending) attention.push({ text: `${summary.remindersPending} pending ${summary.remindersPending === 1 ? 'reminder' : 'reminders'}`, to: { page: 'overview' }, tone: 'info' })
  if (allUpcoming?.unmatched.length) attention.push({ text: `${allUpcoming.unmatched.length} historical ${allUpcoming.unmatched.length === 1 ? 'name is' : 'names are'} not linked to a person`, to: { page: 'analytics' }, tone: 'info' })
  if (history?.issues.length) attention.push({ text: `${history.issues.length} schedule ${history.issues.length === 1 ? 'record needs' : 'records need'} review`, to: { page: 'analytics' }, tone: 'warn' })
  if (admin.openIncidents) attention.push({ text: `${admin.openIncidents} open security ${admin.openIncidents === 1 ? 'incident' : 'incidents'}`, to: { page: 'security' }, tone: 'bad' })

  const months = summary.monthly.map((m) => ({ ...m, assignments: assignments ? assignments.services.filter((s) => s.date.startsWith(m.month)).reduce((n, s) => n + (s.cells.scripture_reader ? 1 : 0) + (s.cells.service_leader ? 1 : 0), 0) : 0, future: m.month > today.slice(0, 7) }))
  const max = Math.max(1, ...months.flatMap((m) => [...metrics].map((k) => m[k])))
  const label = overviewLabel(period, r, today)
  const summaryText = [
    `ECCM Workspace overview · ${label}`,
    `Finalized liturgies: ${summary.liturgies} (all time ${summary.liturgiesAll})`, `Saved bulletins: ${summary.bulletins}`, `Finalized service reviews: ${summary.reviews}`,
    `Active volunteers: ${volunteers?.filter((v) => v.active && v.roles.some((x) => x.active)).length ?? '—'}`, `Upcoming unfilled assignments: ${unfilledUpcoming ?? '—'}`,
    `Pending reminders: ${summary.remindersPending}`, `Upcoming Sunday (${formatDate(sunday)}) readiness: ${ready?.percent ?? '—'}%`,
  ].join('\n')

  return (
    <div className="admin-page">
      <div className="admin-period-row">
        <Segmented label="Reporting period" value={period} options={PERIODS} onChange={setPeriod} />
        {period === 'custom' && (
          <div className="admin-actions">
            <input type="date" aria-label="From" value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} />
            <input type="date" aria-label="To" value={custom.to} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} />
          </div>
        )}
      </div>
      <p className="admin-period"><strong>{label}</strong> · Asia/Manila</p>

      <section className="admin-cards" aria-label="Summary">
        <StatCard label="Finalized liturgies" value={summary.liturgies} note={`${summary.liturgiesAll} all time`} />
        <StatCard label="Liturgies prepared this month" value={summary.liturgiesThisMonth} note="Saved this calendar month" />
        <StatCard label="Active volunteers" value={volunteers?.filter((v) => v.active && v.roles.some((x) => x.active)).length ?? '—'} note="With at least one role" onClick={go({ page: 'volunteers' })} />
        <StatCard label="Upcoming unfilled assignments" value={unfilledUpcoming ?? '—'} note="Leader and reader, from the schedule" warn={!!unfilledUpcoming} onClick={go({ page: 'analytics' })} />
        <StatCard label="Songs in the library" value={songs ? songs.songs.length : '—'} note={songs ? 'Live SongList' : songsChecked ? 'SongList unavailable' : 'Loading…'} onClick={go({ page: 'songs' })} />
        <StatCard label="Songs without chord PDFs" value={missingChords ?? '—'} note="Matched against the chords folder" warn={!!missingChords} unavailable={songsChecked && missingChords === null ? 'Chords folder could not be read' : undefined} onClick={go({ page: 'songs' })} />
        <StatCard label="Saved bulletins" value={summary.bulletins} note="Services in this period" />
        <StatCard label="Finalized service reviews" value={summary.reviews} note="Services in this period" />
        <StatCard label="Pending reminders" value={summary.remindersPending} note="Awaiting approval" />
        <StatCard label="Kids Ministry classes" value="—" unavailable="Kids Ministry is not live yet" />
        <StatCard label="Kids Ministry expenses" value={summary.kids ? `₱${(summary.kids.expenses / 100).toLocaleString('en-PH', { minimumFractionDigits: 2 })}` : '—'} unavailable={summary.kids ? undefined : 'Not set up yet'} />
        <StatCard label="Synchronization problems" value={summary.syncAttention + summary.publishFailed} note="Last Sung and publishing" warn={summary.syncAttention + summary.publishFailed > 0} onClick={go({ page: 'health' })} />
        <StatCard label="Open security incidents" value={admin.openIncidents} note="Suspected, not confirmed" warn={admin.openIncidents > 0} onClick={go({ page: 'security' })} />
      </section>

      <div className="admin-two">
        <Section title="Upcoming Sunday Readiness" note={`${formatDate(sunday)} · ${ready?.templateName}`} id="readiness"
          actions={ready?.percent !== null && ready ? <strong className="admin-readiness tabular-nums">{ready.percent}%</strong> : null}>
          <ul className="admin-ready">
            {ready?.items.map((i) => (
              <li key={i.id}><span>{i.label}</span><Pill tone={READY_TONE[i.status]}>{READY_TEXT[i.status]}</Pill><small className="admin-muted">{i.detail}</small></li>
            ))}
          </ul>
          <p className="admin-muted">The percentage counts only items that apply to this template and can be verified. Nothing is changed from here.</p>
        </Section>
        <Section title="Items requiring attention" id="attention">
          {attention.length ? (
            <ul className="admin-attention">
              {attention.slice(0, 14).map((a, i) => (
                <li key={i}><Pill tone={a.tone}>{a.tone === 'bad' ? 'Review' : a.tone === 'warn' ? 'Attention' : 'Note'}</Pill><button type="button" className="admin-link" onClick={go(a.to)}>{a.text}</button></li>
              ))}
            </ul>
          ) : <p className="admin-empty">Nothing needs attention right now.</p>}
        </Section>
      </div>

      <Section title="Ministry activity" note="Per month. Upcoming months show scheduled assignments only." id="activity"
        actions={<div className="admin-chips" role="group" aria-label="Metrics">{METRICS.map(([id, text]) => (
          <label key={id} className="admin-check"><input type="checkbox" checked={metrics.has(id)} onChange={(e) => setMetrics((m) => { const n = new Set(m); if (e.target.checked) n.add(id); else n.delete(id); return n })} /> {text}</label>
        ))}</div>}>
        <div className="admin-month-scroll">
          <table className="admin-activity-chart">
            <caption className="sr-only">Activity per month</caption>
            <tbody>
              {months.map((m) => (
                <tr key={m.month} className={m.future ? 'is-future' : undefined}>
                  <th scope="row">{new Date(m.month + '-01T00:00:00Z').toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })}{m.future ? <span className="admin-tag">Upcoming</span> : null}</th>
                  <td>
                    {[...metrics].map((k) => (
                      <div key={k} className={`admin-hbar is-${k}`}><span style={{ width: `${(m[k] / max) * 100}%` }} aria-hidden="true" /><em>{METRICS.find((x) => x[0] === k)![1]}: {m[k]}</em></div>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Recent workspace activity" id="recent" note="The workspace uses one shared account, so its actions are not attributed to a person.">
        <ul className="admin-activity">
          {summary.recent.slice(0, 16).map((e, i) => (
            <li key={i}><span><strong>{e.module}</strong> · {e.text}</span><span className="admin-muted">{e.actor} · {when(e.at)} · {e.status}</span></li>
          ))}
          {!summary.recent.length && <li className="admin-empty">No recorded activity yet.</li>}
        </ul>
      </Section>

      <Section title="Reports" id="reports" note="Follows the period above.">
        <div className="admin-actions">
          <button type="button" className={secondaryButton} onClick={() => void navigator.clipboard.writeText(summaryText).then(() => setMessage('Overview summary copied.'))}><ClipboardCopy aria-hidden="true" size={15} /> Copy Summary</button>
          <button type="button" className={secondaryButton} onClick={() => download(`ECCM-Workspace-Overview-${r.from ?? 'all'}.csv`, toCsv([['Month', 'Finalized liturgies', 'Saved bulletins', 'Service reviews', 'Volunteer assignments'], ...months.map((m) => [m.month, m.liturgies, m.bulletins, m.reviews, m.assignments])]))}><Download aria-hidden="true" size={15} /> Download CSV</button>
          <button type="button" className={secondaryButton} onClick={() => window.print()}><Printer aria-hidden="true" size={15} /> Print Report</button>
          <button type="button" className={secondaryButton} onClick={() => setAttempt((n) => n + 1)}><RefreshCw aria-hidden="true" size={15} /> Refresh</button>
        </div>
        {message && <p role="status" className="admin-muted">{message}</p>}
      </Section>
    </div>
  )
}
