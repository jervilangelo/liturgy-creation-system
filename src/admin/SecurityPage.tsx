import { AlertTriangle, Ban, Check, Download, RefreshCw, Search, ShieldCheck } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { toCsv } from '../../shared/assignmentHistory'
import { secondaryButton } from '../components/ActionButtons'
import { Activity } from '../components/Skeleton'
import { useAdmin } from './context'
import { liftRestriction, loadSecurity, myClient, restrictClient, reviewIncident, type Incident, type Restriction, type SecurityEvent } from './data'
import { ConfirmDialog } from './LovPage'
import { download } from './report'
import { STATUS_TONE, when } from './tone'
import { Pill, Section, Segmented, StatCard } from './ui'

const RANGES = [['24h', 'Last 24 hours'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['90d', 'Last 90 days']] as const
type Range = (typeof RANGES)[number][0]
const HOURS: Record<Range, number> = { '24h': 24, '7d': 168, '30d': 720, '90d': 2160 }
const CATEGORY: Record<string, string> = { authentication: 'Sign-in', authorization: 'Access', automated: 'Automated traffic', protection: 'Protection' }
const KIND: Record<string, string> = {
  'login-failed': 'Workspace sign-in failed', 'login-cooldown-started': 'Workspace sign-in cooldown started', 'login-refused-cooldown': 'Sign-in refused during cooldown',
  'admin-login': 'Administrator signed in', 'admin-login-failed': 'Administrator sign-in failed', 'admin-login-cooldown-started': 'Administrator sign-in cooldown started',
  'admin-login-refused-cooldown': 'Administrator sign-in refused during cooldown', 'admin-api-denied': 'Administrator request refused',
  'unauthorized-api': 'Request without a valid session', 'forbidden-api': 'Request refused', 'rate-limited': 'Request rate limited',
  'restricted-client': 'Request from a restricted network', 'suspected-automation': 'Suspected automated traffic',
}
const kindText = (k: string) => KIND[k] ?? k.replace(/-/g, ' ')
const sevTone = (s: string) => STATUS_TONE[s] ?? 'muted'

/** Security Logs: what the application itself observed. Detection rules only observe; restrictions are applied by an administrator. */
export function SecurityPage() {
  const admin = useAdmin()
  const [range, setRange] = useState<Range>('7d')
  const [data, setData] = useState<{ events: SecurityEvent[]; incidents: Incident[]; restrictions: Restriction[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [own, setOwn] = useState<{ key: string | null; mask: string } | null>(null)
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('all')
  const [severity, setSeverity] = useState('all')
  const [selected, setSelected] = useState<SecurityEvent | null>(null)
  const [restrict, setRestrict] = useState<{ key: string; mask: string } | null>(null)
  const [hours, setHours] = useState(24)
  const [reason, setReason] = useState('')
  const [lift, setLift] = useState<Restriction | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const since = useMemo(() => new Date(now - HOURS[range] * 3600_000).toISOString(), [range, now])

  useEffect(() => {
    let live = true
    loadSecurity(since).then((d) => { if (live) { setData(d); setError(null) } }, (e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [since])
  useEffect(() => {
    let live = true
    myClient().then((c) => live && setOwn(c), () => {})
    return () => {
      live = false
    }
  }, [])

  const act = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true)
    setMessage(null)
    try {
      await fn()
      setMessage(done)
      setNow(Date.now())
      admin.refreshIncidents()
      await admin.reloadAudit()
    } catch (e) {
      setMessage((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (error && !data) return <div className="admin-page"><div className="admin-card admin-empty-state"><AlertTriangle aria-hidden="true" size={20} /><h2>Security logs could not be loaded</h2><p>{error}</p><button type="button" className={secondaryButton} onClick={() => setNow(Date.now())}>Try Again</button></div></div>
  if (!data) return <div className="admin-page" aria-busy="true"><p role="status" className="admin-muted"><Activity /> Loading security logs…</p><div className="admin-cards">{Array.from({ length: 6 }, (_, i) => <div key={i} className="admin-stat-card is-skeleton" />)}</div></div>

  const { events, incidents, restrictions } = data
  const sum = (f: (e: SecurityEvent) => boolean) => events.filter(f).reduce((n, e) => n + e.count, 0)
  const failedLogins = sum((e) => e.kind === 'login-failed' || e.kind === 'admin-login-failed')
  const limited = sum((e) => e.kind === 'rate-limited')
  const refused = sum((e) => e.category === 'authorization')
  const clients = new Set(events.filter((e) => e.severity !== 'info').map((e) => e.client_key)).size
  const openList = incidents.filter((i) => i.status !== 'resolved')
  const active = restrictions.filter((r) => !r.lifted_at && r.expires_at > new Date(now).toISOString())

  const days = Math.min(30, Math.ceil(HOURS[range] / 24))
  const trend = Array.from({ length: days }, (_, i) => {
    const d = new Date(now - (days - 1 - i) * 86400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
    const mine = events.filter((e) => new Date(e.last_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }) === d)
    return { d, auth: mine.filter((e) => e.category === 'authentication' && e.kind !== 'admin-login').reduce((n, e) => n + e.count, 0), other: mine.filter((e) => e.category !== 'authentication').reduce((n, e) => n + e.count, 0) }
  })
  const max = Math.max(1, ...trend.map((t) => t.auth + t.other))

  const term = q.trim().toLowerCase()
  const shown = events.filter((e) => (category === 'all' || e.category === category) && (severity === 'all' || e.severity === severity) &&
    (!term || [kindText(e.kind), e.path, e.client_mask, e.reason ?? '', e.account ?? ''].some((x) => x.toLowerCase().includes(term))))
  const csv = () => download(`ECCM-Workspace-Security-${range}.csv`, toCsv([
    ['First seen', 'Last seen', 'Category', 'Event', 'Severity', 'Confidence', 'Network', 'Method', 'Path', 'Status', 'Count', 'Action', 'Reason'],
    ...shown.map((e) => [e.first_at, e.last_at, CATEGORY[e.category] ?? e.category, kindText(e.kind), e.severity, e.confidence ?? '', e.client_mask, e.method ?? '', e.path, e.status ?? '', e.count, e.action, e.reason ?? '']),
  ]))

  return (
    <div className="admin-page">
      <div className="admin-period-row">
        <Segmented label="Range" value={range} options={RANGES} onChange={setRange} />
        <button type="button" className={secondaryButton} onClick={() => setNow(Date.now())}><RefreshCw aria-hidden="true" size={15} /> Refresh</button>
      </div>
      <p className="admin-banner is-info" role="note"><ShieldCheck aria-hidden="true" size={15} /> Detection runs in observation mode: suspicious patterns open incidents for review, and nothing is blocked automatically. Networks are shown masked and are not identified with people.</p>

      <section className="admin-cards" aria-label="Summary">
        <StatCard label="Failed sign-ins" value={failedLogins} warn={failedLogins > 0} note="Workspace and administrator" />
        <StatCard label="Refused requests" value={refused} note="No session or not permitted" />
        <StatCard label="Rate-limited requests" value={limited} />
        <StatCard label="Networks with warnings" value={clients} note="Masked addresses" />
        <StatCard label="Open incidents" value={openList.length} warn={openList.length > 0} />
        <StatCard label="Active restrictions" value={active.length} note="Applied by an administrator" />
      </section>

      <Section title="Trend" note="Events per day (Asia/Manila)." id="trend">
        <div className="admin-columns" role="img" aria-label="Security events per day">
          {trend.map((t) => (
            <div key={t.d} title={`${t.d}: ${t.auth} sign-in, ${t.other} other`}>
              <span className="is-other" style={{ height: `${(t.other / max) * 100}%` }} />
              <span className="is-auth" style={{ height: `${(t.auth / max) * 100}%` }} />
            </div>
          ))}
        </div>
        <p className="admin-legend"><span><i className="is-auth" /> Sign-in events</span><span><i className="is-other" /> Access, rate limiting and automated traffic</span></p>
      </Section>

      <Section title="Incidents" note="Opened by detection rules when a pattern crosses a threshold. Confidence reflects how strong the evidence is, not a verdict." id="incidents">
        {incidents.length ? (
          <ul className="admin-incidents">
            {incidents.slice(0, 40).map((i) => (
              <li key={i.id} className={`is-${i.status}`}>
                <div>
                  <p><Pill tone={sevTone(i.severity)}>{i.severity}</Pill> <strong>{kindText(i.kind)}</strong> <span className="admin-muted">· {i.confidence} confidence · {i.client_mask}</span></p>
                  <p className="admin-muted">{i.summary} · {i.events} events · opened {when(i.opened_at)}, last {when(i.last_at)}{i.reviewed_by ? ` · ${i.status} by ${i.reviewed_by}` : ''}</p>
                </div>
                <div className="admin-row-actions">
                  {i.status === 'open' && <button type="button" className={secondaryButton} disabled={busy} onClick={() => void act(() => reviewIncident(i.id, 'acknowledged'), 'Incident acknowledged.')}>Acknowledge</button>}
                  {i.status !== 'resolved' && <button type="button" className={secondaryButton} disabled={busy} onClick={() => void act(() => reviewIncident(i.id, 'resolved'), 'Incident marked reviewed.')}><Check aria-hidden="true" size={15} /> Mark Reviewed</button>}
                  {i.status === 'resolved' && <button type="button" className={secondaryButton} disabled={busy} onClick={() => void act(() => reviewIncident(i.id, 'open'), 'Incident reopened.')}>Reopen</button>}
                  {i.client_key !== own?.key && !active.some((r) => r.client_key === i.client_key) && <button type="button" className={secondaryButton} disabled={busy} onClick={() => { setReason(kindText(i.kind)); setRestrict({ key: i.client_key, mask: i.client_mask }) }}><Ban aria-hidden="true" size={15} /> Restrict</button>}
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="admin-empty">No incidents have been opened.</p>}
        {message && <p role="status" className="admin-muted">{message}</p>}
      </Section>

      <Section title="Temporary restrictions" note="Refuse workspace requests from one network for up to 7 days. Your own network can’t be restricted, and sign-in pages stay reachable." id="restrictions">
        {restrictions.length ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th scope="col">Network</th><th scope="col">Reason</th><th scope="col">Applied</th><th scope="col">Until</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>{restrictions.slice(0, 50).map((r) => {
                const on = !r.lifted_at && r.expires_at > new Date(now).toISOString()
                return (
                  <tr key={r.id}>
                    <td>{r.client_mask}</td><td>{r.reason}</td><td>{when(r.created_at)}{r.created_by ? ` · ${r.created_by}` : ''}</td><td>{when(r.expires_at)}</td>
                    <td><Pill tone={on ? 'warn' : 'muted'}>{on ? 'Active' : r.lifted_at ? `Lifted${r.lifted_by ? ` by ${r.lifted_by}` : ''}` : 'Expired'}</Pill></td>
                    <td>{on && <button type="button" className={secondaryButton} disabled={busy} onClick={() => setLift(r)}>Lift</button>}</td>
                  </tr>
                )
              })}</tbody>
            </table>
          </div>
        ) : <p className="admin-empty">No restrictions have been applied.</p>}
      </Section>

      <Section title="Events" note="Repeated events from one network in the same minute are combined. Kept for 90 days." id="events"
        actions={<div className="admin-toolbar">
          <label className="admin-search"><Search aria-hidden="true" size={15} /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search events" aria-label="Search events" /></label>
          <label><span className="sr-only">Category</span><select value={category} onChange={(e) => setCategory(e.target.value)}><option value="all">All categories</option>{Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label><span className="sr-only">Severity</span><select value={severity} onChange={(e) => setSeverity(e.target.value)}><option value="all">All severities</option>{['high', 'medium', 'low', 'info'].map((s) => <option key={s}>{s}</option>)}</select></label>
        </div>}>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th scope="col">Last seen</th><th scope="col">Event</th><th scope="col">Severity</th><th scope="col">Network</th><th scope="col">Path</th><th scope="col" className="is-num">Count</th></tr></thead>
            <tbody>{shown.slice(0, 200).map((e) => (
              <tr key={e.id} className="is-clickable" onClick={() => setSelected(e)}>
                <td className="is-date">{when(e.last_at)}</td>
                <td><button type="button" className="admin-link" onClick={(ev) => { ev.stopPropagation(); setSelected(e) }}>{kindText(e.kind)}</button><span className="admin-muted"> · {CATEGORY[e.category] ?? e.category}</span></td>
                <td><Pill tone={sevTone(e.severity)}>{e.severity}</Pill></td>
                <td>{e.client_mask}{e.client_key === own?.key ? <span className="admin-tag">You</span> : null}</td>
                <td><code>{e.method ? `${e.method} ` : ''}{e.path || '—'}</code></td>
                <td className="is-num">{e.count}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        {!shown.length && <p className="admin-empty">No events match.</p>}
        <button type="button" className={secondaryButton} disabled={!shown.length} onClick={csv}><Download aria-hidden="true" size={15} /> Download CSV</button>
      </Section>

      <Section title="What this can and cannot see" id="limits">
        <ul className="admin-notes">
          <li>Only requests that reach ECCM Workspace’s own functions are recorded. Traffic stopped earlier by Vercel’s platform protection, and requests for static pages, are not visible here.</li>
          <li>The Vercel Web Application Firewall is not configured for this project; its logs, if enabled later, stay in the Vercel dashboard.</li>
          <li>Networks are stored as keyed hashes with a masked address for display. A network can be shared by many people, so it is never treated as a person.</li>
          <li>Passwords, tokens, cookies, request bodies and ministry records are never logged. User agents are kept as context only and never decide a verdict.</li>
          <li>Detection rules observe and open incidents; they do not block. Rate limits and sign-in cooldowns work as before.</li>
        </ul>
      </Section>

      {selected && (
        <ConfirmDialog title={kindText(selected.kind)} body={`${CATEGORY[selected.category] ?? selected.category} · ${selected.severity}${selected.confidence ? ` · ${selected.confidence} confidence` : ''}`} action="Close" onCancel={() => setSelected(null)} onConfirm={() => setSelected(null)}>
          <dl className="admin-dl">
            <dt>First seen</dt><dd>{when(selected.first_at)}</dd>
            <dt>Last seen</dt><dd>{when(selected.last_at)}</dd>
            <dt>Occurrences</dt><dd>{selected.count}</dd>
            <dt>Network</dt><dd>{selected.client_mask}{selected.client_key === own?.key ? ' (your network)' : ''}</dd>
            <dt>Request</dt><dd><code>{selected.method ?? ''} {selected.path || '—'}</code>{selected.status ? ` · ${selected.status}` : ''}</dd>
            {selected.account && <><dt>Account</dt><dd>{selected.account}</dd></>}
            {selected.reason && <><dt>Reason</dt><dd>{selected.reason}</dd></>}
            <dt>Response</dt><dd>{selected.action}</dd>
            {selected.user_agent && <><dt>User agent</dt><dd className="admin-wrap">{selected.user_agent}</dd></>}
          </dl>
          {selected.client_key !== own?.key && !active.some((r) => r.client_key === selected.client_key) && selected.severity !== 'info' && (
            <button type="button" className={secondaryButton} onClick={() => { setReason(kindText(selected.kind)); setRestrict({ key: selected.client_key, mask: selected.client_mask }); setSelected(null) }}><Ban aria-hidden="true" size={15} /> Restrict this network</button>
          )}
        </ConfirmDialog>
      )}
      {restrict && (
        <ConfirmDialog title={`Restrict ${restrict.mask}?`} body="Workspace requests from this network will be refused until the restriction ends or is lifted. Everyone sharing the network is affected." action="Restrict"
          onCancel={() => setRestrict(null)}
          onConfirm={() => { const t = restrict; setRestrict(null); void act(() => restrictClient(t.key, t.mask, reason.trim() || 'Administrator decision', hours, own?.key ?? ''), `Restricted ${t.mask} for ${hours} hours.`) }}>
          <label className="admin-field"><span>Reason</span><input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} /></label>
          <label className="admin-field"><span>Duration</span>
            <select value={hours} onChange={(e) => setHours(Number(e.target.value))}>{[[1, '1 hour'], [6, '6 hours'], [24, '24 hours'], [72, '3 days'], [168, '7 days']].map(([h, t]) => <option key={h} value={h}>{t}</option>)}</select>
          </label>
        </ConfirmDialog>
      )}
      {lift && (
        <ConfirmDialog title={`Lift the restriction on ${lift.client_mask}?`} body="Requests from this network will be accepted again straight away." action="Lift Restriction"
          onCancel={() => setLift(null)} onConfirm={() => { const r = lift; setLift(null); void act(() => liftRestriction(r.id), 'Restriction lifted.') }} />
      )}
    </div>
  )
}
