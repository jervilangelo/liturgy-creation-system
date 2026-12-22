import { AlertTriangle, ArrowLeft, ClipboardCopy, Download, ExternalLink, Printer, RefreshCw, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { formatDate, toCsv } from '../../shared/assignmentHistory'
import { secondaryButton } from '../components/ActionButtons'
import { Activity } from '../components/Skeleton'
import { usageLabels } from '../utils/songPicker'
import { goAdmin, useAdmin } from './context'
import { fetchSongs, loadSongUsage, type SongsPayload } from './data'
import { OVERVIEW_PERIODS, overviewLabel, overviewRange, type OverviewPeriod } from './period'
import { download } from './report'
import { selections, SLOT_LABEL, songProfile, songStats, type SavedLiturgy, type SongRow, type SongStats } from './songs'
import type { Tone } from './tone'
import { Pill, Section, Segmented, StatCard } from './ui'

const USAGE_TONE: Record<string, Tone> = { red: 'bad', softRed: 'warn', yellow: 'info', green: 'ok', gray: 'muted', invalid: 'bad', future: 'info' }
const USAGE_TEXT: Record<string, string> = { ...usageLabels, invalid: 'Unreadable Last Sung', future: 'Last Sung in the future' }
const CHORD_TEXT: Record<SongRow['chords'], [string, Tone]> = { pdf: ['Chord PDF', 'ok'], link: ['Chord link only', 'info'], missing: ['No chord PDF', 'warn'], unknown: ['Not checked', 'muted'] }
const SORTS = [['most', 'Most used'], ['least', 'Least used'], ['recent', 'Recently used'], ['title', 'Title']] as const
type Sort = (typeof SORTS)[number][0]

/** Song Library Analytics. Read only: nothing here writes to the SongList, Drive or the liturgies. */
export function SongsPage({ song }: { song?: string }) {
  const admin = useAdmin()
  const { today, history } = admin
  const [period, setPeriod] = useState<OverviewPeriod>('12m')
  const [custom, setCustom] = useState({ from: '', to: '' })
  const [payload, setPayload] = useState<SongsPayload | null>(null)
  const [liturgies, setLiturgies] = useState<SavedLiturgy[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<Sort>('most')
  const [limit, setLimit] = useState(25)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    Promise.all([fetchSongs(attempt > 0), loadSongUsage()]).then(([p, l]) => {
      if (!live) return
      setPayload(p)
      setLiturgies(l ?? [])
      setError(null)
    }, (e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [attempt])

  const r = useMemo(() => overviewRange(period, today, custom), [period, today, custom])
  const all = useMemo(() => (liturgies ? selections(liturgies, history?.services ?? [], today) : []), [liturgies, history, today])
  const stats = useMemo(() => (payload ? songStats(payload.songs, all, payload.chords, r, today) : null), [payload, all, r, today])

  if (error && !payload) return <div className="admin-page"><div className="admin-card admin-empty-state"><AlertTriangle aria-hidden="true" size={20} /><h2>The song library could not be read</h2><p>{error}</p><button type="button" className={secondaryButton} onClick={() => setAttempt((n) => n + 1)}>Try Again</button></div></div>
  if (!stats || !payload) return <div className="admin-page" aria-busy="true"><p role="status" className="admin-muted"><Activity /> Reading the SongList, saved liturgies and the chords folder…</p><div className="admin-cards">{Array.from({ length: 8 }, (_, i) => <div key={i} className="admin-stat-card is-skeleton" />)}</div></div>

  if (song) return <SongProfileView stats={stats} all={all} songKey={song} today={today} />

  const label = overviewLabel(period, r, today)
  const term = q.trim().toLowerCase()
  const sorted = stats.rows.filter((x) => !term || x.title.toLowerCase().includes(term) || x.song?.themes?.some((t) => t.toLowerCase().includes(term)))
  sorted.sort((a, b) => sort === 'title' ? a.title.localeCompare(b.title) : sort === 'least' ? a.count - b.count || a.title.localeCompare(b.title) : sort === 'recent' ? (b.last ?? '').localeCompare(a.last ?? '') : b.count - a.count || a.title.localeCompare(b.title))
  const top = stats.rows.filter((x) => x.count > 0).slice(0, 12)
  const max = Math.max(1, ...top.map((x) => x.count))
  const L = stats.library
  const open = (key: string) => goAdmin({ page: 'songs', song: key })
  const summaryText = [
    `ECCM Workspace song library · ${label}`,
    `Songs in the SongList: ${L.total}`, `Recorded song selections: ${L.scheduled} (${L.unique} different songs)`,
    `Not used for over 5 months: ${L.notRecently}`, `No recorded usage: ${L.neverRecorded}`, `CPP songs recorded: ${L.cpp}`,
    `With chord PDFs: ${L.withChords ?? 'not checked'}`, `Without chord PDFs: ${L.missingChords ?? 'not checked'}`,
    `Most used: ${top.slice(0, 5).map((x) => `${x.title} (${x.count})`).join(', ') || 'none'}`,
  ].join('\n')
  const csv = () => download(`ECCM-Workspace-Songs-${r.from ?? 'all'}.csv`, toCsv([
    ['Title', 'Selections in period', 'Share of selections', 'First recorded', 'Last recorded', 'Last Sung (SongList)', 'Recency', 'Chords', 'Themes'],
    ...stats.rows.map((x) => [x.title, x.count, `${(x.pct * 100).toFixed(1)}%`, x.first ?? '', x.last ?? '', x.song?.lastSung ?? '', USAGE_TEXT[x.usage] ?? x.usage, CHORD_TEXT[x.chords][0], (x.song?.themes ?? []).join('; ')]),
  ]))

  return (
    <div className="admin-page">
      <div className="admin-period-row">
        <Segmented label="Reporting period" value={period} options={OVERVIEW_PERIODS} onChange={setPeriod} />
        {period === 'custom' && (
          <div className="admin-actions">
            <input type="date" aria-label="From" value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} />
            <input type="date" aria-label="To" value={custom.to} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} />
          </div>
        )}
      </div>
      <p className="admin-period"><strong>{label}</strong> · Song records cover {stats.coverage.services} services{stats.coverage.from ? `, ${formatDate(stats.coverage.from)} to ${formatDate(stats.coverage.to!)}` : ''}</p>
      {payload.chordsError && <p className="admin-banner is-warn" role="status">The chords folder could not be read ({payload.chordsError}), so chord coverage is shown as not checked.</p>}

      <section className="admin-cards" aria-label="Summary">
        <StatCard label="Songs in the SongList" value={L.total} note={`Retrieved ${new Date(payload.fetchedAt).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' })}`} />
        <StatCard label="Song selections" value={L.scheduled} note="Past services in this period" />
        <StatCard label="Different songs used" value={L.unique} note="In this period" />
        <StatCard label="Not used for over 5 months" value={L.notRecently} note="From Last Sung" />
        <StatCard label="No recorded usage" value={L.neverRecorded} note="No Last Sung and no record" />
        <StatCard label="CPP songs recorded" value={L.cpp} note="Different songs, all time" />
        <StatCard label="With chord PDFs" value={L.withChords ?? '—'} unavailable={L.withChords === null ? 'Chords folder not read' : undefined} />
        <StatCard label="Without chord PDFs" value={L.missingChords ?? '—'} warn={!!L.missingChords} unavailable={L.missingChords === null ? 'Chords folder not read' : undefined} />
      </section>

      <div className="admin-two">
        <Section title="Most used songs" note="Past services in this period. Upcoming services are scheduled, not sung." id="frequency">
          {top.length ? (
            <ol className="admin-rank">
              {top.map((x) => (
                <li key={x.key}>
                  <button type="button" className="admin-link" onClick={() => open(x.key)}>{x.title}</button>
                  <div className="admin-hbar"><span style={{ width: `${(x.count / max) * 100}%` }} aria-hidden="true" /><em>{x.count} {x.count === 1 ? 'time' : 'times'} · {(x.pct * 100).toFixed(1)}%</em></div>
                </li>
              ))}
            </ol>
          ) : <p className="admin-empty">No songs are recorded for past services in this period.</p>}
        </Section>
        <Section title="Recency" note="Uses the same Last Sung rules as the song picker." id="recency">
          <ul className="admin-recency">
            {Object.entries(stats.recency).map(([k, rows]) => (
              <li key={k}>
                <details>
                  <summary><Pill tone={USAGE_TONE[k]}>{USAGE_TEXT[k]}</Pill><strong className="tabular-nums">{rows.length}</strong></summary>
                  <p className="admin-muted">{rows.slice(0, 40).map((x) => x.title).join(' · ') || 'None'}{rows.length > 40 ? ` and ${rows.length - 40} more` : ''}</p>
                </details>
              </li>
            ))}
          </ul>
          {L.invalidLastSung > 0 && <p className="admin-banner is-warn">{L.invalidLastSung} {L.invalidLastSung === 1 ? 'song has' : 'songs have'} a Last Sung value that can’t be read as a date.</p>}
        </Section>
      </div>

      <div className="admin-two">
        <Section title="Themes" note="From the SongList. Selections count past services in this period." id="themes">
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th scope="col">Theme</th><th scope="col" className="is-num">Songs</th><th scope="col" className="is-num">Selections</th></tr></thead>
              <tbody>{stats.themes.slice(0, 20).map((t) => <tr key={t.theme}><td>{t.theme}</td><td className="is-num">{t.songs}</td><td className="is-num">{t.selections}</td></tr>)}</tbody>
            </table>
          </div>
          {!stats.themes.length && <p className="admin-empty">No themes are recorded in the SongList.</p>}
        </Section>
        <Section title="CPP songs" note="New or reintroduced only where the liturgy recorded it." id="cpp">
          {stats.cpp.length ? (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th scope="col">Date</th><th scope="col">Song</th><th scope="col">Recorded as</th><th scope="col" className="is-num">Used later</th><th scope="col">Chords</th></tr></thead>
                <tbody>{[...stats.cpp].reverse().slice(0, 24).map((c, i) => (
                  <tr key={i}><td className="is-date">{formatDate(c.date)}</td><td>{c.raw}{!c.inLibrary && <> <Pill tone="muted">Not in SongList</Pill></>}</td><td>{c.kind === 'new' ? 'New song' : c.kind === 'reintroduced' ? 'Reintroduced' : 'Not recorded'}</td><td className="is-num">{c.later}</td><td><Pill tone={CHORD_TEXT[c.chords][1]}>{CHORD_TEXT[c.chords][0]}</Pill></td></tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="admin-empty">No CPP songs are recorded.</p>}
        </Section>
      </div>

      <Section title="Songs by position" note="Most used per liturgy position, past services in this period." id="positions">
        <div className="admin-positions">
          {Object.entries(stats.positions).filter(([, rows]) => rows.length).map(([slot, rows]) => (
            <div key={slot}><h3>{SLOT_LABEL[slot as keyof typeof SLOT_LABEL]}</h3><ol>{rows.slice(0, 5).map((x) => <li key={x.title}>{x.title} <span className="admin-muted">· {x.count}</span></li>)}</ol></div>
          ))}
        </div>
        {!Object.values(stats.positions).some((p) => p.length) && <p className="admin-empty">No songs are recorded for past services in this period.</p>}
      </Section>

      <Section title="All songs" id="all"
        actions={<div className="admin-toolbar">
          <label className="admin-search"><Search aria-hidden="true" size={15} /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title or theme" aria-label="Search songs" /></label>
          <label><span className="sr-only">Sort</span><select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>{SORTS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
        </div>}>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th scope="col">Title</th><th scope="col" className="is-num">In period</th><th scope="col">Last recorded</th><th scope="col">Last Sung</th><th scope="col">Chords</th></tr></thead>
            <tbody>{sorted.slice(0, limit).map((x) => (
              <tr key={x.key}>
                <td><button type="button" className="admin-link" onClick={() => open(x.key)}>{x.title}</button>{!x.song && <> <Pill tone="muted">Not in SongList</Pill></>}</td>
                <td className="is-num">{x.count}</td>
                <td>{x.last ? formatDate(x.last) : '—'}</td>
                <td><Pill tone={USAGE_TONE[x.usage] ?? 'muted'}>{USAGE_TEXT[x.usage] ?? x.usage}</Pill></td>
                <td><Pill tone={CHORD_TEXT[x.chords][1]}>{CHORD_TEXT[x.chords][0]}</Pill></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        {sorted.length > limit && <button type="button" className={secondaryButton} onClick={() => setLimit((n) => n + 50)}>Show more ({sorted.length - limit} left)</button>}
        {!sorted.length && <p className="admin-empty">No songs match.</p>}
      </Section>

      <Section title="Data quality" note="Found while reading; nothing is corrected automatically." id="quality">
        <ul className="admin-attention">
          <li><Pill tone={L.missingLyrics ? 'warn' : 'ok'}>{L.missingLyrics}</Pill><span>Songs without a lyrics link</span></li>
          <li><Pill tone={L.missingThemes ? 'warn' : 'ok'}>{L.missingThemes}</Pill><span>Songs without a theme</span></li>
          <li><Pill tone={L.duplicates.length ? 'warn' : 'ok'}>{L.duplicates.length}</Pill><span>Possible duplicate titles{L.duplicates.length ? `: ${L.duplicates.slice(0, 6).map((d) => d.join(' / ')).join('; ')}` : ''}</span></li>
          <li><Pill tone={stats.unmatched.length ? 'warn' : 'ok'}>{stats.unmatched.length}</Pill><span>Scheduled titles not found in the SongList{stats.unmatched.length ? `: ${stats.unmatched.slice(0, 8).map((u) => `${u.raw} (${u.dates.length})`).join(', ')}` : ''}</span></li>
        </ul>
      </Section>

      <Section title="Sources" id="sources">
        <p className="admin-muted">Titles, themes, links and Last Sung come from the live SongList. Song selections come from finalized liturgies saved in ECCM Workspace ({stats.coverage.liturgies} services) and, for dates without one, the song rows of the Service Planning sheet ({stats.coverage.worksheet} services). A service is counted once. Chord coverage matches titles against the chords folder in Google Drive.</p>
        <div className="admin-actions">
          <button type="button" className={secondaryButton} onClick={() => void navigator.clipboard.writeText(summaryText).then(() => setMessage('Song summary copied.'))}><ClipboardCopy aria-hidden="true" size={15} /> Copy Summary</button>
          <button type="button" className={secondaryButton} onClick={csv}><Download aria-hidden="true" size={15} /> Download CSV</button>
          <button type="button" className={secondaryButton} onClick={() => window.print()}><Printer aria-hidden="true" size={15} /> Print Report</button>
          <button type="button" className={secondaryButton} onClick={() => setAttempt((n) => n + 1)}><RefreshCw aria-hidden="true" size={15} /> Refresh</button>
        </div>
        {message && <p role="status" className="admin-muted">{message}</p>}
      </Section>
    </div>
  )
}

function SongProfileView({ stats, all, songKey, today }: { stats: SongStats; all: ReturnType<typeof selections>; songKey: string; today: string }) {
  const p = songProfile(stats, all, songKey, today)
  const back = <button type="button" className="admin-link admin-back" onClick={() => goAdmin({ page: 'songs' })}><ArrowLeft aria-hidden="true" size={15} /> Song Library Analytics</button>
  if (!p) return <div className="admin-page">{back}<p className="admin-empty">This song is not in the SongList or the recorded services.</p></div>
  const s = p.row.song
  const max = Math.max(1, ...p.monthly.map((m) => m.count))
  return (
    <div className="admin-page">
      {back}
      <header className="admin-lov-head">
        <div>
          <h2>{p.row.title}</h2>
          <p className="admin-muted">{s ? (s.themes?.length ? s.themes.join(' · ') : 'No themes recorded') : 'Not in the SongList'}</p>
        </div>
        <div className="admin-actions">
          {s?.lyricsUrl && <a className={secondaryButton} href={s.lyricsUrl} target="_blank" rel="noreferrer">Lyrics <ExternalLink aria-hidden="true" size={14} /></a>}
          {s?.chordsUrl && <a className={secondaryButton} href={s.chordsUrl} target="_blank" rel="noreferrer">Chords <ExternalLink aria-hidden="true" size={14} /></a>}
        </div>
      </header>
      <section className="admin-cards" aria-label="Song summary">
        <StatCard label="Times recorded" value={p.history.filter((h) => !h.upcoming).length} note="All past services" />
        <StatCard label="This year" value={p.thisYear} />
        <StatCard label="This month" value={p.thisMonth} />
        <StatCard label="Last Sung (SongList)" value={s?.lastSung && /^\d{4}-/.test(s.lastSung) ? formatDate(s.lastSung) : s?.lastSung ?? '—'} note={USAGE_TEXT[p.row.usage]} />
        <StatCard label="First recorded" value={p.row.first ? formatDate(p.row.first) : '—'} />
        <StatCard label="Chords" value={CHORD_TEXT[p.row.chords][0]} warn={p.row.chords === 'missing'} />
      </section>
      <div className="admin-two">
        <Section title="Per month" id="monthly">
          {p.monthly.length ? <ol className="admin-rank">{p.monthly.map((m) => (
            <li key={m.month}><span>{new Date(m.month + '-01T00:00:00Z').toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })}</span><div className="admin-hbar"><span style={{ width: `${(m.count / max) * 100}%` }} aria-hidden="true" /><em>{m.count}</em></div></li>
          ))}</ol> : <p className="admin-empty">No recorded services.</p>}
        </Section>
        <Section title="Service history" id="history">
          <ul className="admin-activity">
            {[...p.history].reverse().map((h, i) => (
              <li key={i}><span>{formatDate(h.date)} · {SLOT_LABEL[h.slot]}{h.cpp && h.cpp !== 'not recorded' ? ` (${h.cpp === 'new' ? 'new' : 'reintroduced'})` : ''}</span><span className="admin-muted">{h.upcoming ? 'Scheduled' : 'Recorded'} · {h.source === 'liturgy' ? 'Saved liturgy' : 'Service Planning sheet'}</span></li>
            ))}
            {!p.history.length && <li className="admin-empty">No recorded services.</li>}
          </ul>
        </Section>
      </div>
    </div>
  )
}
