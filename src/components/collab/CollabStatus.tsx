import { Check, CircleAlert, CloudOff, RefreshCw } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { avatarSlots, logicalPlanners } from '../../collab/arrivals'
import type { Collab } from '../../collab/useSharedDraft'
import { usePlanners } from '../../services/planners'
import { Avatar } from '../Avatar'

const dot: Record<Collab['connection'], string> = {
  connecting: 'bg-faint',
  live: 'bg-success',
  reconnecting: 'bg-[#c58a12]',
  offline: 'bg-danger',
}
/** The same states as CSS colors, for the halo around the dot. */
const dotColor: Record<Collab['connection'], string> = {
  connecting: 'var(--color-faint)',
  live: 'var(--color-success)',
  reconnecting: '#c58a12',
  offline: 'var(--color-danger)',
}
const label: Record<Collab['connection'], string> = {
  connecting: 'Connecting…',
  live: 'Live',
  reconnecting: 'Reconnecting…',
  offline: 'Offline',
}

/**
 * Connection state and who is here. The status (dot, "Live", "4 editors online") and the avatar
 * group are separate regions that never overlap: in the sidebar the avatars take their own row,
 * in the header they follow the text. Several tabs of one planner count once.
 */
export function PresenceIndicator({ collab, onChangeName }: { collab: Collab; onChangeName: () => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const statusRef = useRef<HTMLButtonElement>(null)
  const group = useRef<HTMLDivElement>(null)
  const [slots, setSlots] = useState(4)
  const planners = usePlanners()
  const people = logicalPlanners(collab.editors)
  const count = people.length
  const live = collab.connection === 'live'
  const { shown, more } = avatarSlots(count, slots)
  const countText = `${count} ${count === 1 ? 'editor' : 'editors'} online`

  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent) {
        if (e.key !== 'Escape') return
        setOpen(false)
        statusRef.current?.focus()
      } else if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  // How many avatars fit is measured from the group's own width, not the window.
  useEffect(() => {
    const el = group.current
    if (!el) return
    const measure = () => {
      const style = getComputedStyle(el)
      const size = parseFloat(style.getPropertyValue('--presence-avatar')) || 28
      const gap = parseFloat(style.columnGap) || 4
      if (el.clientWidth > 0) setSlots(Math.max(1, Math.floor((el.clientWidth + gap) / (size + gap))))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [live, count])

  return (
    <div ref={ref} className="presence relative">
      <div className="presence-row">
        <button
          ref={statusRef}
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-haspopup="true"
          aria-label={live ? `${label.live}, ${countText}. Show who is here.` : `${label[collab.connection]}. Show who is here.`}
          className="presence-status"
        >
          <span aria-hidden="true" className={`presence-dot size-2 shrink-0 rounded-full ${dot[collab.connection]}`} style={{ '--dot': dotColor[collab.connection] } as CSSProperties} />
          <span className="presence-text">
            <span className="presence-state">{label[collab.connection]}</span>
            {live && (
              <span className="presence-count">
                <span className="presence-count-long">{countText}</span>
                <span className="presence-count-short">{count}</span>
              </span>
            )}
          </span>
        </button>
        {live && count > 0 && (
          <div ref={group} className="presence-avatars" role="group" aria-label="Planners online">
            {people.slice(0, shown).map((p) => (
              <button key={p.key} type="button" className="presence-avatar" data-name={p.me ? `${p.name} (you)` : p.name} aria-label={`${p.name}${p.me ? ' (you)' : ''}, online. Show everyone.`} onClick={() => setOpen(true)}>
                <Avatar name={p.name} src={planners.picture(p.name)} size={28} />
              </button>
            ))}
            {more > 0 && (
              <button type="button" className="presence-avatar presence-more" data-name={`${more} more`} aria-label={`${more} more ${more === 1 ? 'planner' : 'planners'} online. Show everyone.`} onClick={() => setOpen(true)}>
                +{more}
              </button>
            )}
          </div>
        )}
      </div>
      {open && (
        <div className="popover presence-popover absolute right-0 top-full max-h-[70dvh] overflow-y-auto z-30 mt-1 w-64 rounded-md border border-line bg-surface p-2 shadow-[0_10px_28px_rgba(0,0,0,0.12)]">
          <p className="px-2 pt-1 pb-2 text-[12px] text-muted">{live ? `${countText} · planning this date` : label[collab.connection]}</p>
          <ul className="space-y-0.5">
            {people.map((p) => (
              <li key={p.key} className="flex items-center gap-2.5 rounded px-2 py-1.5 text-sm">
                <Avatar name={p.name} src={planners.picture(p.name)} size={28} />
                <span className="min-w-0 flex-1 truncate">
                  {p.name}
                  {p.me && <span className="text-muted"> (you)</span>}
                  {p.sessions.length > 1 && <span className="text-muted"> · {p.sessions.length} tabs</span>}
                </span>
                <span role="img" aria-label="online" className="size-2 shrink-0 rounded-full bg-success" />
              </li>
            ))}
            {count === 0 && <li className="px-2 py-1.5 text-sm text-muted">{live ? 'Nobody else is here yet.' : 'Connecting…'}</li>}
          </ul>
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              onChangeName()
            }}
            className="mt-1 w-full rounded px-2 py-1.5 text-left text-sm font-medium text-accent hover:bg-raised"
          >
            Change my name
          </button>
        </div>
      )}
    </div>
  )
}

/** Draft persistence, separate from the live connection: only "saved" once the database confirms. */
export function SaveStatus({ collab }: { collab: Collab }) {
  const s = collab.saveStatus
  return (
    <p role="status" aria-live="polite" className="flex items-center gap-1.5 text-[13px] text-muted">
      {s === 'saved' && (
        <>
          <Check aria-hidden="true" className="size-3.5 text-success" strokeWidth={2.25} />
          All changes saved
        </>
      )}
      {s === 'saving' && (
        <>
          <RefreshCw aria-hidden="true" className="size-3.5 animate-spin" strokeWidth={2} />
          Saving…
        </>
      )}
      {s === 'offline' && (
        <>
          <CloudOff aria-hidden="true" className="size-3.5 text-danger" strokeWidth={2} />
          <span className="text-danger">Offline · changes not synced yet</span>
        </>
      )}
      {s === 'failed' && (
        <>
          <CircleAlert aria-hidden="true" className="size-3.5 text-danger" strokeWidth={2} />
          <span className="text-danger">{collab.saveError ?? 'Synchronization failed'}</span>
          <button type="button" onClick={collab.retry} className="font-medium text-accent underline underline-offset-2 hover:text-ink">
            Retry
          </button>
        </>
      )}
    </p>
  )
}

/** Shown under a field when someone else saved a different value while this user was editing it. */
export function ConflictNotice({
  value,
  theirs,
  editor,
  onMine,
  onTheirs,
}: {
  value: string
  theirs: string
  editor?: string
  onMine: () => void
  onTheirs: () => void
}) {
  return (
    <div role="alert" className="mt-1.5 rounded-md border border-notice-line bg-notice-bg px-3 py-2 text-[13px] text-notice-ink">
      <p>
        {editor ?? 'Someone'} changed this to <strong className="font-medium">{theirs ? `“${theirs}”` : 'empty'}</strong> while you
        were editing{value ? ` “${value}”` : ''}.
      </p>
      <div className="mt-1.5 flex gap-3">
        <button type="button" onClick={onMine} className="font-medium underline underline-offset-2 hover:text-ink">
          Keep mine
        </button>
        <button type="button" onClick={onTheirs} className="font-medium underline underline-offset-2 hover:text-ink">
          Use theirs
        </button>
      </div>
    </div>
  )
}
