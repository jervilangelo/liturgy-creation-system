import { X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import type { Change } from '../../shared/kids'
import { shortDate } from './model'

/** A native modal: focus stays inside, Escape closes, it becomes a bottom sheet on phones. */
export function Dialog({ open, title, subtitle, onClose, children, footer, wide = false, busy = false }: {
  open: boolean
  title: string
  subtitle?: ReactNode
  onClose: () => void
  children: ReactNode
  footer: ReactNode
  wide?: boolean
  busy?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      className={'kids-dialog' + (wide ? ' is-wide' : '')}
      aria-labelledby={titleId}
      aria-busy={busy || undefined}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) onClose()
      }}
      onClick={(e) => e.target === ref.current && !busy && onClose()}
    >
      {open && (
        <div className="kids-dialog-inner">
          <header>
            <div>
              <h2 id={titleId}>{title}</h2>
              {subtitle && <p>{subtitle}</p>}
            </div>
            <button type="button" className="kids-icon-btn" aria-label="Close" onClick={onClose} disabled={busy}>
              <X size={18} aria-hidden="true" />
            </button>
          </header>
          <div className="kids-dialog-body">{children}</div>
          <footer>{footer}</footer>
        </div>
      )}
    </dialog>
  )
}

const KIND: Record<Change['kind'], string> = {
  cancelled: 'Cancelled',
  moved: 'Moved',
  'new-date': 'New Sunday',
  unscheduled: 'Unscheduled',
  inserted: 'Added',
  removed: 'Removed',
  edited: 'Updated',
  kept: 'Unchanged',
}

/** The rows a change touches: old and new date, and people when they change. */
export function ChangeList({ changes, created }: { changes: Change[]; created: string[] }) {
  if (!changes.length) return <p className="kids-muted">Nothing in the sheet changes.</p>
  return (
    <ol className="kids-changes" aria-label="Changes to the schedule">
      {changes.map((c) => {
        const name = c.lesson !== null ? `Lesson ${c.lesson}` : c.label
        const peopleChanged = c.teacher[0] !== c.teacher[1] || c.assistants[0] !== c.assistants[1]
        return (
          <li key={c.id} className={'is-' + c.kind}>
            <span className="kids-change-kind">{KIND[c.kind]}</span>
            <div className="kids-change-main">
              <strong>{name}</strong>
              {c.title && <span className="kids-change-title">{c.title}</span>}
              {peopleChanged && (
                <span className="kids-change-people">
                  {c.teacher[1] || 'No teacher'}
                  {c.assistants[1] ? ` · ${c.assistants[1]}` : ''}
                  {!c.teacher[1] && c.kind !== 'inserted' && c.kind !== 'removed' && <em> · needs assignment</em>}
                </span>
              )}
            </div>
            <span className="kids-change-dates">
              {c.from && <del>{shortDate(c.from)}</del>}
              {c.from && c.to && <span aria-hidden="true">→</span>}
              {c.to ? <ins className={created.includes(c.to) ? 'is-new' : ''}>{shortDate(c.to)}</ins> : c.kind !== 'removed' && <ins>No date</ins>}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

export function ReviewList({ review }: { review: string[] }) {
  if (!review.length) return null
  return (
    <div className="kids-banner is-warn" role="alert">
      <strong>Needs review before saving</strong>
      <ul>{review.map((r) => <li key={r}>{r}</li>)}</ul>
    </div>
  )
}
