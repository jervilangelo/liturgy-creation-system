import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Pencil, Trash2, X } from 'lucide-react'
import type { Rotation } from '../../hooks/useRotation'
import { addDays, todayIn } from '../../utils/dateUtils'
import { ROLES, ROLE_LABEL, WINDOW_WEEKS, isUnavailable, rotationMembers, rotationStats, type Declaration, type Role } from '../../utils/rotation'
import { primaryButton, secondaryButton } from '../ActionButtons'
import { Activity } from '../Skeleton'

const fmt = new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const fmtShort = new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const monthName = new Intl.DateTimeFormat('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const at = (iso: string) => new Date(iso + 'T00:00:00Z')
const formatDate = (iso: string) => fmt.format(at(iso))
const formatRange = (d: Declaration) => (d.start === d.end ? formatDate(d.start) : `${fmtShort.format(at(d.start))} – ${formatDate(d.end)}`)
const PERIODS = [
  ['4w', 'Last 4 weeks', 28],
  ['12w', `Last ${WINDOW_WEEKS} weeks`, 84],
  ['6m', 'Last 6 months', 182],
  ['year', 'Current year', 0],
] as const

function monthDays(month: string) {
  const first = month + '-01'
  const start = addDays(first, -at(first).getUTCDay())
  return Array.from({ length: 42 }, (_, i) => addDays(start, i))
}

/** Declare unavailability and review the rotation, in one sheet. */
export function AvailabilitySheet({ open, onClose, rotation, date }: { open: boolean; onClose: () => void; rotation: Rotation; date: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const today = todayIn()
  const members = useMemo(() => rotationMembers(), [])
  const [tab, setTab] = useState<'availability' | 'rotation'>('availability')
  const [member, setMember] = useState('')
  const [mode, setMode] = useState<'dates' | 'range'>('dates')
  const [picked, setPicked] = useState<string[]>([])
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [reason, setReason] = useState('')
  const [editing, setEditing] = useState<Declaration | null>(null)
  const [month, setMonth] = useState(date.slice(0, 7))
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const [role, setRole] = useState<Role>('serviceLeader')
  const [period, setPeriod] = useState<(typeof PERIODS)[number][0]>('12w')

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      setMonth(date.slice(0, 7))
      setMessage(null)
      dialog.showModal()
    }
    if (!open && dialog.open) dialog.close()
  }, [open, date])

  const reset = () => {
    setPicked([])
    setStart('')
    setEnd('')
    setReason('')
    setEditing(null)
  }
  const upcoming = rotation.declarations.filter((d) => d.end >= today)
  const valid = !!member && (mode === 'dates' ? picked.length > 0 : !!start && !!end && end >= start)

  async function save() {
    if (!valid) return
    setBusy(true)
    setMessage(null)
    try {
      const ranges = mode === 'dates' ? [...picked].sort().map((d) => ({ start: d, end: d })) : [{ start, end }]
      await rotation.declare(member, ranges, reason, editing?.id)
      setMessage({ text: `Saved under ${member}’s name.` })
      reset()
    } catch (e) {
      setMessage({ text: (e as Error).message || 'Could not save. Retry.', error: true })
    } finally {
      setBusy(false)
    }
  }
  async function remove(d: Declaration) {
    setBusy(true)
    try {
      await rotation.remove(d.id)
      setRemoving(null)
      if (editing?.id === d.id) reset()
    } catch (e) {
      setMessage({ text: (e as Error).message || 'Could not remove. Retry.', error: true })
    } finally {
      setBusy(false)
    }
  }
  function edit(d: Declaration) {
    setTab('availability')
    setEditing(d)
    setMember(d.member)
    setMode('range')
    setStart(d.start)
    setEnd(d.end)
    setReason(d.reason ?? '')
    setMonth(d.start.slice(0, 7))
  }

  const days = monthDays(month)
  const inRange = (d: string) => mode === 'range' && start && end && d >= start && d <= end
  const periodFrom = period === 'year' ? today.slice(0, 4) + '-01-01' : addDays(today, -(PERIODS.find((p) => p[0] === period)![2] as number))
  const rows = rotationStats(role, rotation.history, rotation.declarations, periodFrom, today, date)
  const scale = Math.max(1, ...rows.map((r) => Math.max(r.count, r.share)))

  return (
    <dialog
      ref={ref}
      className="availability-sheet"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <header>
        <h2 id={titleId}>Availability and rotation</h2>
        <button type="button" className="sheet-close" aria-label="Close" onClick={onClose}>
          <X aria-hidden="true" />
        </button>
      </header>
      <div className="sheet-tabs" role="tablist" aria-label="Availability and rotation">
        {(['availability', 'rotation'] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {t === 'availability' ? 'Availability' : 'Rotation'}
          </button>
        ))}
      </div>
      {rotation.error && (
        <p className="sheet-error" role="alert">
          {rotation.error}{' '}
          <button type="button" onClick={rotation.refresh}>
            Retry
          </button>
        </p>
      )}

      {tab === 'availability' ? (
        <div className="sheet-body">
          <section aria-label={editing ? 'Edit declaration' : 'Declare unavailability'}>
            <h3>{editing ? 'Edit declaration' : 'Declare unavailability'}</h3>
            <label className="sheet-field">
              Member
              <select value={member} onChange={(e) => setMember(e.target.value)}>
                <option value="">Choose a name…</option>
                {members.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
            <p className="sheet-note">
              Recorded under the selected member’s name. The shared account can’t confirm who made it. It applies to every role they serve in.
            </p>
            <div className="sheet-segment" role="radiogroup" aria-label="Unavailable">
              {(['dates', 'range'] as const).map((m) => (
                <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} disabled={!!editing && m === 'dates'}>
                  {m === 'dates' ? 'Dates' : 'Date range'}
                </button>
              ))}
            </div>
            {mode === 'range' && (
              <div className="sheet-range">
                <label className="sheet-field">
                  From
                  <input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
                </label>
                <label className="sheet-field">
                  To
                  <input type="date" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} />
                </label>
              </div>
            )}

            <div className="cal" aria-label="Availability calendar">
              <div className="cal-head">
                <button type="button" aria-label="Previous month" onClick={() => setMonth(addDays(month + '-01', -1).slice(0, 7))}>
                  <ChevronLeft aria-hidden="true" />
                </button>
                <span>{monthName.format(at(month + '-01'))}</span>
                <button type="button" aria-label="Next month" onClick={() => setMonth(addDays(month + '-28', 7).slice(0, 7))}>
                  <ChevronRight aria-hidden="true" />
                </button>
              </div>
              <div className="cal-grid">
                {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
                  <span key={i} className="cal-dow" aria-hidden="true">
                    {d}
                  </span>
                ))}
                {days.map((d) => {
                  const others = rotation.declarations.filter((x) => x.start <= d && d <= x.end).length
                  const mine = !!member && isUnavailable(member, d, rotation.declarations)
                  const chosen = mode === 'dates' ? picked.includes(d) : !!inRange(d)
                  return (
                    <button
                      key={d}
                      type="button"
                      className="cal-day"
                      data-outside={!d.startsWith(month) || undefined}
                      data-sunday={at(d).getUTCDay() === 0 || undefined}
                      data-service={d === date || undefined}
                      data-chosen={chosen || undefined}
                      data-mine={mine || undefined}
                      aria-pressed={mode === 'dates' ? chosen : undefined}
                      aria-label={`${formatDate(d)}${others ? `, ${others} unavailable` : ''}`}
                      onClick={() => {
                        if (mode === 'dates') setPicked((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d]))
                        else if (!start || (start && end) || d < start) {
                          setStart(d)
                          setEnd('')
                        } else setEnd(d)
                      }}
                    >
                      {Number(d.slice(8))}
                      {others > 0 && <i aria-hidden="true" />}
                    </button>
                  )
                })}
              </div>
              <p className="cal-legend">
                <span data-legend="service">This service</span>
                <span data-legend="mine">{member ? 'Already declared' : 'Choose a member'}</span>
                <span data-legend="dot">Someone unavailable</span>
              </p>
            </div>

            <label className="sheet-field">
              Reason <span>Optional</span>
              <input type="text" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Out of town" />
            </label>
            <div className="sheet-actions">
              {editing && (
                <button type="button" className={secondaryButton} onClick={reset} disabled={busy}>
                  Cancel edit
                </button>
              )}
              <button type="button" className={primaryButton} onClick={() => void save()} disabled={!valid || busy}>
                {busy && <Activity />}
                {editing ? 'Save changes' : 'Save declaration'}
              </button>
            </div>
            {message && (
              <p className={'sheet-message' + (message.error ? ' is-error' : '')} role={message.error ? 'alert' : 'status'}>
                {message.text}
              </p>
            )}
          </section>

          <section aria-label="Declarations">
            <h3>Declarations</h3>
            {rotation.loading && !rotation.declarations.length ? (
              <div className="skeleton" role="status">
                <span className="sr-only">Loading declarations…</span>
                <span className="skeleton-bar" style={{ width: '70%' }} />
                <span className="skeleton-bar" style={{ width: '55%' }} />
              </div>
            ) : upcoming.length ? (
              <ul className="decl-list">
                {upcoming.map((d) => (
                  <li key={d.id}>
                    <div>
                      <strong>{d.member}</strong>
                      <span>
                        {formatRange(d)}
                        {d.reason && ` · ${d.reason}`}
                      </span>
                    </div>
                    {removing === d.id ? (
                      <span className="decl-confirm">
                        <button type="button" onClick={() => void remove(d)} disabled={busy}>
                          Remove
                        </button>
                        <button type="button" onClick={() => setRemoving(null)}>
                          Keep
                        </button>
                      </span>
                    ) : (
                      <span className="decl-actions">
                        <button type="button" aria-label={`Edit ${d.member}, ${formatRange(d)}`} onClick={() => edit(d)}>
                          <Pencil aria-hidden="true" />
                        </button>
                        <button type="button" aria-label={`Remove ${d.member}, ${formatRange(d)}`} onClick={() => setRemoving(d.id)}>
                          <Trash2 aria-hidden="true" />
                        </button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="sheet-empty">No upcoming declarations. Everyone is available unless they say otherwise.</p>
            )}
          </section>
        </div>
      ) : (
        <div className="sheet-body is-rotation">
          <div className="rotation-controls">
            <div className="sheet-segment" role="radiogroup" aria-label="Role">
              {ROLES.map((r) => (
                <button key={r} type="button" role="radio" aria-checked={role === r} onClick={() => setRole(r)}>
                  {ROLE_LABEL[r]}
                </button>
              ))}
            </div>
            <select value={period} onChange={(e) => setPeriod(e.target.value as typeof period)} aria-label="Period">
              {PERIODS.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <p className="sheet-note">
            Bars show finalized assignments; the mark shows each member’s fair share, adjusted for the Sundays they were available.
          </p>
          <ul className="rotation-rows">
            {rows.map((r) => (
              <li key={r.member}>
                <div className="rotation-name">
                  <strong>{r.member}</strong>
                  <span data-unavailable={!r.available || undefined}>{r.available ? `Available ${fmtShort.format(at(date))}` : `Unavailable ${fmtShort.format(at(date))}`}</span>
                </div>
                <div className="rotation-bar" aria-hidden="true">
                  <span style={{ width: `${(r.count / scale) * 100}%` }} />
                  <i style={{ left: `${(r.share / scale) * 100}%` }} />
                </div>
                <div className="rotation-meta">
                  <span className="tabular">
                    {r.count} · fair share {r.share.toFixed(1)}
                  </span>
                  <span>{r.lastServed ? `Last ${fmtShort.format(at(r.lastServed))}` : 'Not served in this record'}</span>
                  {r.upcoming && <span>Next {fmtShort.format(at(r.upcoming))}</span>}
                  {r.declarations.length > 0 && <span>Away {r.declarations.map(formatRange).join(', ')}</span>}
                </div>
              </li>
            ))}
          </ul>
          {!rotation.history.length && <p className="sheet-empty">No finalized liturgies yet. The rotation builds from finalized services.</p>}
        </div>
      )}
    </dialog>
  )
}
