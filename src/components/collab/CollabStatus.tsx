import { Check, CircleAlert, CloudOff, RefreshCw } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { initials } from '../../collab/identity'
import type { Collab } from '../../collab/useSharedDraft'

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

/** Header pill: connection state and who is here. Opens a short list of editors. */
export function PresenceIndicator({ collab, onChangeName }: { collab: Collab; onChangeName: () => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const count = collab.editors.length

  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  return (
    <div ref={ref} className="presence relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="true"
        className="inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-md px-1 sm:h-9 sm:gap-2 sm:px-2.5 text-sm text-muted transition-colors hover:bg-raised hover:text-ink"
      >
        <span aria-hidden="true" className={`presence-dot size-2 shrink-0 rounded-full ${dot[collab.connection]}`} style={{ '--dot': dotColor[collab.connection] } as CSSProperties} />
        <span className="presence-inline font-medium text-ink max-[480px]:sr-only">{label[collab.connection]}</span>
        {collab.connection === 'live' && (
          <span className="presence-inline hidden tabular-nums sm:inline">
            · {count} {count === 1 ? 'editor' : 'editors'} online
          </span>
        )}
        {collab.connection === 'live' && <span className="presence-inline tabular-nums sm:hidden">· {count}</span>}
        {/* The sidebar footer row (wide screens): state over the count, then who is here. */}
        <span className="presence-rail presence-text">
          <span className="presence-state">{label[collab.connection]}</span>
          {collab.connection === 'live' && <span className="presence-count">{count} {count === 1 ? 'editor' : 'editors'} online</span>}
        </span>
        {collab.connection === 'live' && count > 0 && (
          <span className="presence-rail presence-avatars" aria-hidden="true">
            {collab.editors.slice(0, 3).map((e) => (
              <span key={e.session} title={e.name}>{initials(e.name)}</span>
            ))}
            {count > 3 && <span>+{count - 3}</span>}
          </span>
        )}
      </button>
      {open && (
        <div className="popover absolute right-0 top-full max-h-[70dvh] overflow-y-auto z-30 mt-1 w-64 rounded-md border border-line bg-surface p-2 shadow-[0_10px_28px_rgba(0,0,0,0.12)]">
          <p className="px-2 pt-1 pb-2 text-[12px] text-muted"><span className="min-[481px]:hidden">{label[collab.connection]} &middot; </span>Planning this date now</p>
          <ul className="space-y-0.5">
            {collab.editors.map((e) => (
              <li key={e.session} className="flex items-center gap-2.5 rounded px-2 py-1.5 text-sm">
                <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[11px] font-semibold text-accent">
                  {initials(e.name)}
                </span>
                <span className="min-w-0 truncate">
                  {e.name}
                  {e.me && <span className="text-muted"> (you)</span>}
                </span>
              </li>
            ))}
            {count === 0 && <li className="px-2 py-1.5 text-sm text-muted">Connecting…</li>}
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
