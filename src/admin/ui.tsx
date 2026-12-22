import type { ReactNode } from 'react'
import type { Tone } from './tone'

/** Small shared pieces for the console pages, in the existing admin styles. */
export function StatCard({ label, value, note, warn, onClick, unavailable }: { label: string; value: ReactNode; note?: string; warn?: boolean; onClick?: () => void; unavailable?: string }) {
  const body = (
    <>
      <span className="admin-stat-label">{label}</span>
      {unavailable ? <span className="admin-stat-na">Unavailable</span> : <strong className="tabular-nums">{value}</strong>}
      <span className="admin-stat-note">{unavailable ?? note}</span>
    </>
  )
  const cls = 'admin-stat-card' + (warn ? ' is-warn' : '') + (unavailable ? ' is-na' : '')
  return onClick ? <button type="button" className={cls + ' is-link'} onClick={onClick}>{body}</button> : <div className={cls}>{body}</div>
}

export function Section({ title, note, actions, children, id }: { title: string; note?: ReactNode; actions?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section className="admin-card" id={id} aria-labelledby={id ? id + '-title' : undefined}>
      <div className="admin-card-head">
        <h2 id={id ? id + '-title' : undefined}>{title}</h2>
        {note && <p>{note}</p>}
        {actions && <div className="admin-head-actions">{actions}</div>}
      </div>
      {children}
    </section>
  )
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="admin-segmented" role="radiogroup" aria-label={label}>
      {options.map(([id, text]) => (
        <button key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onChange(id)}>{text}</button>
      ))}
    </div>
  )
}

export function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`admin-pill is-${tone}`}>{children}</span>
}
