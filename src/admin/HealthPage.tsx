import { AlertTriangle, Download, PlugZap, RefreshCw, Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { toCsv } from '../../shared/assignmentHistory'
import { primaryButton, secondaryButton } from '../components/ActionButtons'
import { Activity } from '../components/Skeleton'
import { fetchSongs, loadHealthHistory, loadSyncHistory, runHealth, testRealtime, type HealthResult, type HealthRow, type SyncEvent } from './data'
import { download } from './report'
import { STATUS_TEXT, STATUS_TONE, when } from './tone'
import { Pill, Section, Segmented } from './ui'

const RANGES = [['24h', 'Last 24 hours'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['custom', 'Custom']] as const
type Range = (typeof RANGES)[number][0]
const HOURS: Record<Exclude<Range, 'custom'>, number> = { '24h': 24, '7d': 168, '30d': 720 }
const RANK: Record<string, number> = { unavailable: 3, degraded: 2, operational: 1, not_configured: 0 }
const REALTIME = { id: 'supabase-realtime', name: 'Supabase Realtime' }

function rangeWindow(range: Range, custom: { from: string; to: string }) {
  if (range !== 'custom') return { since: new Date(Date.now() - HOURS[range] * 3600_000), until: new Date() }
  const since = custom.from ? new Date(custom.from + 'T00:00:00+08:00') : new Date(Date.now() - 7 * 86400_000)
  const until = custom.to ? new Date(custom.to + 'T23:59:59+08:00') : new Date()
  return { since, until }
}

/** System Health: live checks of each integration, their recorded history, and synchronization activity. */
export function HealthPage() {
  const [current, setCurrent] = useState<HealthResult[] | null>(null)
  const [checking, setChecking] = useState(false)
  const [checkError, setCheckError] = useState<string | null>(null)
  const [realtime, setRealtime] = useState<HealthResult | null>(null)
  const [range, setRange] = useState<Range>('24h')
  const [custom, setCustom] = useState({ from: '', to: '' })
  const [rows, setRows] = useState<HealthRow[] | null>(null)
  const [sync, setSync] = useState<SyncEvent[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('all')
  const [kind, setKind] = useState('all')
  const [retry, setRetry] = useState<string | null>(null)
  const w = useMemo(() => rangeWindow(range, custom), [range, custom])

  const check = useCallback(async () => {
    setChecking(true)
    setCheckError(null)
    try {
      const [h, rt] = await Promise.all([runHealth(), testRealtime().catch((e: Error) => ({ status: 'unavailable', latency: null, detail: e.message }))])
      setCurrent(h.results)
      setRealtime({ ...REALTIME, ...rt, checkedAt: new Date().toISOString() })
      setAttempt((n) => n + 1)
    } catch (e) {
      setCheckError((e as Error).message)
    } finally {
      setChecking(false)
    }
  }, [])
  useEffect(() => {
    let live = true
    runHealth().then((h) => live && setCurrent(h.results), (e: Error) => live && setCheckError(e.message))
    return () => {
      live = false
    }
  }, [])
  useEffect(() => {
    let live = true
    Promise.all([loadHealthHistory(w.since.toISOString()), loadSyncHistory(w.since.toISOString())]).then(([h, s]) => {
      if (!live) return
      const until = w.until.toISOString()
      setRows(h.filter((x) => x.at <= until))
      setSync((s ?? []).filter((x) => x.at <= until))
      setLoadError(null)
    }, (e: Error) => live && setLoadError(e.message))
    return () => {
      live = false
    }
  }, [w, attempt])

  const cards = useMemo(() => (current ? [...current, ...(realtime ? [realtime] : [])] : null), [current, realtime])
  const integrations = useMemo(() => {
    const names = new Map<string, string>([...(cards ?? []).map((c) => [c.id, c.name] as const)])
    for (const r of rows ?? []) if (!names.has(r.integration)) names.set(r.integration, r.integration)
    return [...names.entries()]
  }, [cards, rows])
  const buckets = range === '24h' ? 24 : range === '7d' ? 28 : 30
  const span = w.until.getTime() - w.since.getTime()
  const strip = (id: string) => {
    const cells: (string | null)[] = Array(buckets).fill(null)
    for (const r of rows ?? []) {
      if (r.integration !== id) continue
      const i = Math.min(buckets - 1, Math.max(0, Math.floor(((new Date(r.at).getTime() - w.since.getTime()) / span) * buckets)))
      if (cells[i] === null || (RANK[r.status] ?? 0) > (RANK[cells[i]!] ?? 0)) cells[i] = r.status
    }
    return cells
  }
  const statsOf = (id: string) => {
    const mine = (rows ?? []).filter((r) => r.integration === id && r.status !== 'not_configured')
    const up = mine.filter((r) => r.status === 'operational').length
    const lat = mine.map((r) => r.latency_ms).filter((x): x is number => x !== null)
    const last = (rows ?? []).find((r) => r.integration === id && r.status === 'unavailable')
    return { checks: mine.length, uptime: mine.length ? Math.round((up / mine.length) * 1000) / 10 : null, latency: lat.length ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) : null, lastFailure: last?.at ?? null }
  }

  const kinds = [...new Set((sync ?? []).map((s) => s.operation))].sort()
  const term = q.trim().toLowerCase()
  const shown = (sync ?? []).filter((s) => (status === 'all' || s.status === status) && (kind === 'all' || s.operation === kind) &&
    (!term || [s.operation, s.source, s.destination, s.detail ?? '', s.correlation ?? ''].some((x) => x.toLowerCase().includes(term))))
  const failed = (sync ?? []).filter((s) => s.status === 'failed').length
  const retryRead = async () => {
    setRetry('Reading the SongList again…')
    try {
      const s = await fetchSongs(true)
      setRetry(`SongList read again: ${s.songs.length} songs.`)
      setAttempt((n) => n + 1)
    } catch (e) {
      setRetry(`SongList still unavailable: ${(e as Error).message}`)
    }
  }

  return (
    <div className="admin-page">
      <Section title="Integrations" note={current ? `Checked ${when(current[0]?.checkedAt)}. Checks are read only and cached for a minute.` : undefined} id="integrations"
        actions={<button type="button" className={primaryButton} disabled={checking} onClick={() => void check()}>{checking ? <Activity /> : <PlugZap aria-hidden="true" size={15} />} Test Connections</button>}>
        {checkError && <p role="alert" className="admin-banner is-error">The checks could not run: {checkError}</p>}
        {!cards && !checkError ? <div className="admin-cards">{Array.from({ length: 10 }, (_, i) => <div key={i} className="admin-stat-card is-skeleton" />)}</div> : (
          <div className="admin-health-grid">
            {(cards ?? []).map((c) => (
              <article key={c.id} className="admin-health-card">
                <header><h3>{c.name}</h3><Pill tone={STATUS_TONE[c.status] ?? 'muted'}>{STATUS_TEXT[c.status] ?? c.status}</Pill></header>
                <p className="admin-muted">{c.latency !== null ? `${c.latency} ms` : '—'}{c.detail ? ` · ${c.detail}` : ''}</p>
              </article>
            ))}
            {!realtime && cards && <article className="admin-health-card"><header><h3>{REALTIME.name}</h3><Pill tone="muted">Not tested</Pill></header><p className="admin-muted">Tested from this browser with Test Connections.</p></article>}
          </div>
        )}
      </Section>

      <div className="admin-period-row">
        <Segmented label="History range" value={range} options={RANGES} onChange={setRange} />
        {range === 'custom' && (
          <div className="admin-actions">
            <input type="date" aria-label="From" value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} />
            <input type="date" aria-label="To" value={custom.to} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} />
          </div>
        )}
        <button type="button" className={secondaryButton} onClick={() => setAttempt((n) => n + 1)}><RefreshCw aria-hidden="true" size={15} /> Refresh</button>
      </div>
      {loadError && <p role="alert" className="admin-banner is-error"><AlertTriangle aria-hidden="true" size={15} /> History could not be loaded: {loadError}</p>}

      <Section title="Availability history" note="Worst result per interval. Checks run when an administrator tests connections; health history is kept for 30 days." id="history">
        {rows === null ? <p className="admin-muted"><Activity /> Loading history…</p> : (
          <div className="admin-table-wrap">
            <table className="admin-table admin-uptime">
              <thead><tr><th scope="col">Integration</th><th scope="col">Timeline</th><th scope="col" className="is-num">Checks</th><th scope="col" className="is-num">Operational</th><th scope="col" className="is-num">Avg response</th><th scope="col">Last failure</th></tr></thead>
              <tbody>{integrations.map(([id, name]) => {
                const s = statsOf(id)
                return (
                  <tr key={id}>
                    <th scope="row">{name}</th>
                    <td><div className="admin-strip" role="img" aria-label={`${name}: ${s.checks} checks in range`}>{strip(id).map((c, i) => <span key={i} className={c ? `is-${STATUS_TONE[c] ?? 'muted'}` : undefined} />)}</div></td>
                    <td className="is-num">{s.checks}</td>
                    <td className="is-num">{s.uptime === null ? '—' : `${s.uptime}%`}</td>
                    <td className="is-num">{s.latency === null ? '—' : `${s.latency} ms`}</td>
                    <td>{s.lastFailure ? when(s.lastFailure) : '—'}</td>
                  </tr>
                )
              })}</tbody>
            </table>
          </div>
        )}
        {rows?.length === 0 && <p className="admin-empty">No checks are recorded in this range yet. Test Connections records one.</p>}
      </Section>

      <Section title="Synchronization activity" note={sync ? `${sync.length} in range · ${failed} failed. Kept for 90 days.` : undefined} id="sync"
        actions={<div className="admin-toolbar">
          <label className="admin-search"><Search aria-hidden="true" size={15} /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search operations" aria-label="Search synchronization activity" /></label>
          <label><span className="sr-only">Operation</span><select value={kind} onChange={(e) => setKind(e.target.value)}><option value="all">All operations</option>{kinds.map((k) => <option key={k}>{k}</option>)}</select></label>
          <label><span className="sr-only">Status</span><select value={status} onChange={(e) => setStatus(e.target.value)}><option value="all">All statuses</option><option value="succeeded">Succeeded</option><option value="failed">Failed</option><option value="pending">Pending</option></select></label>
        </div>}>
        {sync === null ? <p className="admin-muted"><Activity /> Loading activity…</p> : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th scope="col">When</th><th scope="col">Operation</th><th scope="col">From → to</th><th scope="col">Status</th><th scope="col" className="is-num">Duration</th><th scope="col">Detail</th></tr></thead>
              <tbody>{shown.slice(0, 150).map((s, i) => (
                <tr key={i}>
                  <td className="is-date">{when(s.at)}</td><td>{s.operation}</td><td>{s.source} → {s.destination}</td>
                  <td><Pill tone={STATUS_TONE[s.status] ?? 'muted'}>{STATUS_TEXT[s.status] ?? s.status}</Pill></td>
                  <td className="is-num">{s.duration !== null ? `${s.duration} ms` : '—'}</td>
                  <td>{s.detail ?? ''}{s.status === 'failed' && s.operation === 'SongList retrieval' && <> <button type="button" className="admin-link" onClick={() => void retryRead()}>Read again</button></>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        {sync && !shown.length && <p className="admin-empty">No synchronization activity matches.</p>}
        {retry && <p role="status" className="admin-muted">{retry}</p>}
        <p className="admin-muted">Only reads can be retried here. Writes (Last Sung updates, schedule changes, publishing) are retried from the page that made them, so nothing is written twice.</p>
        <button type="button" className={secondaryButton} disabled={!sync?.length} onClick={() => download('ECCM-Workspace-Sync-Activity.csv', toCsv([['When', 'Operation', 'Source', 'Destination', 'Status', 'Duration (ms)', 'Detail'], ...shown.map((s) => [s.at, s.operation, s.source, s.destination, s.status, s.duration ?? '', s.detail ?? ''])]))}><Download aria-hidden="true" size={15} /> Download CSV</button>
      </Section>

      <Section title="Resources and quotas" id="quotas">
        <p className="admin-muted">Vercel, Supabase and Google Cloud usage and quotas are not available to the console: reading them needs account-level access tokens that the workspace does not hold. Check them in each provider’s dashboard.</p>
      </Section>
    </div>
  )
}
