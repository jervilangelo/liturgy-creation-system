import type { MonthRow } from '../../shared/assignmentHistory'

/**
 * Small, dependency-free charts in the app's tokens. Bars use the accent (Scripture/Creed Reader)
 * and ink (Service Leader); upcoming months are hatched, and every value is also written out, so
 * nothing depends on colour alone.
 */
export interface BarRow {
  key: string
  label: string
  value: number
  detail: string
  muted?: boolean
  badge?: string
}

export function BarList({ rows, caption, tone, onSelect, empty }: { rows: BarRow[]; caption: string; tone: 'reader' | 'leader'; onSelect?: (key: string) => void; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  if (!rows.length) return <p className="admin-empty">{empty}</p>
  return (
    <ul className={`admin-bars is-${tone}`} aria-label={caption}>
      {rows.map((r) => {
        const content = (
          <>
            <span className="admin-bar-name">
              {r.label}
              {r.badge && <span className="admin-tag">{r.badge}</span>}
            </span>
            <span className="admin-bar-track" aria-hidden="true">
              <span className="admin-bar-fill" style={{ width: `${(r.value / max) * 100}%` }} />
            </span>
            <span className="admin-bar-value tabular-nums">{r.value}</span>
            <span className="admin-bar-detail">{r.detail}</span>
          </>
        )
        return (
          <li key={r.key} className={r.muted ? 'is-muted' : undefined}>
            {onSelect ? <button type="button" onClick={() => onSelect(r.key)}>{content}</button> : <div>{content}</div>}
          </li>
        )
      })}
    </ul>
  )
}

const MONTH = (m: string) => new Date(m + '-01T00:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
const YEAR = (m: string) => m.slice(0, 4)

export function MonthChart({ months, show, onMonth }: { months: MonthRow[]; show: { reader: boolean; leader: boolean; unfilled: boolean }; onMonth?: (month: string) => void }) {
  if (!months.length) return <p className="admin-empty">No services in this period.</p>
  const series = [
    show.reader && { key: 'reader', label: 'Scripture/Creed Reader', cls: 'is-reader', get: (m: MonthRow) => m.reader },
    show.leader && { key: 'leader', label: 'Service Leader', cls: 'is-leader', get: (m: MonthRow) => m.leader },
    show.unfilled && { key: 'unfilled', label: 'Unfilled slots', cls: 'is-unfilled', get: (m: MonthRow) => (show.reader ? m.unfilledReader : 0) + (show.leader ? m.unfilledLeader : 0) },
  ].filter(Boolean) as { key: string; label: string; cls: string; get: (m: MonthRow) => number }[]
  const max = Math.max(1, ...months.flatMap((m) => series.map((s) => s.get(m))))
  const top = Math.max(4, Math.ceil(max / 2) * 2)
  const W = 44, GAP = 3, H = 132, PAD = 18
  const bw = (W - GAP * (series.length + 1)) / series.length
  const width = months.length * W
  return (
    <figure className="admin-month">
      <div className="admin-month-scroll">
        <svg viewBox={`0 0 ${width + 26} ${H + PAD + 28}`} style={{ minWidth: Math.min(width + 26, 320), width: '100%' }} role="img" aria-label="Assignments per month">
          <defs>
            <pattern id="admin-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="5" height="5" className="admin-hatch-bg" />
              <line x1="0" y1="0" x2="0" y2="5" className="admin-hatch-line" />
            </pattern>
          </defs>
          {[0, top / 2, top].map((v) => {
            const y = PAD + H - (v / top) * H
            return (
              <g key={v} className="admin-grid">
                <line x1={24} x2={width + 24} y1={y} y2={y} />
                <text x={18} y={y + 3} textAnchor="end">{v}</text>
              </g>
            )
          })}
          {months.map((m, i) => {
            const x = 24 + i * W
            return (
              <g key={m.month} className={'admin-month-col' + (m.future ? ' is-future' : '')} tabIndex={onMonth ? 0 : undefined} role={onMonth ? 'button' : undefined}
                aria-label={`${MONTH(m.month)} ${YEAR(m.month)}: ${series.map((s) => `${s.label} ${s.get(m)}`).join(', ')}${m.future ? ' (upcoming)' : ''}`}
                onClick={() => onMonth?.(m.month)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onMonth?.(m.month))}>
                <rect x={x} y={PAD} width={W} height={H} className="admin-month-hit" />
                {series.map((s, j) => {
                  const h = (s.get(m) / top) * H
                  return <rect key={s.key} x={x + GAP + j * (bw + GAP)} y={PAD + H - h} width={bw} height={Math.max(h, s.get(m) ? 1 : 0)} rx={2} className={`admin-month-bar ${s.cls}`} fill={m.future ? 'url(#admin-hatch)' : undefined} />
                })}
                <text x={x + W / 2} y={PAD + H + 14} textAnchor="middle" className="admin-month-label">{MONTH(m.month)}</text>
                {(i === 0 || m.month.endsWith('-01')) && <text x={x + W / 2} y={PAD + H + 26} textAnchor="middle" className="admin-month-year">{YEAR(m.month)}</text>}
              </g>
            )
          })}
        </svg>
      </div>
      <figcaption className="admin-legend">
        {series.map((s) => <span key={s.key}><i className={s.cls} aria-hidden="true" />{s.label}</span>)}
        {months.some((m) => m.future) && <span><i className="is-future-key" aria-hidden="true" />Upcoming (scheduled)</span>}
      </figcaption>
      <div className="sr-only"><table>
        <caption>Assignments per month</caption>
        <thead><tr><th>Month</th>{series.map((s) => <th key={s.key}>{s.label}</th>)}</tr></thead>
        <tbody>{months.map((m) => <tr key={m.month}><td>{MONTH(m.month)} {YEAR(m.month)}{m.future ? ' (upcoming)' : ''}</td>{series.map((s) => <td key={s.key}>{s.get(m)}</td>)}</tr>)}</tbody>
      </table></div>
    </figure>
  )
}
