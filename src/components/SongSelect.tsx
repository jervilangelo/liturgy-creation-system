import { FieldLabel } from './FieldLabel'
import { ChevronDown, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { displaySongTitle } from '../../shared/songs'
import type { SongLibrary } from '../hooks/useSongLibrary'
import { SongLinks, SongPicker, UsageLine } from './SongPicker'

interface Props {
  id: string
  label: string
  hint?: string
  /** The song's liturgical role, shown muted beside the label (presentation only). */
  role?: string
  value: string
  invalid: boolean
  library: SongLibrary
  onChange: (value: string) => void
  onClear: () => void
  /** A small element at the right of the label row (e.g. who else is choosing). */
  action?: React.ReactNode
}

/** Searchable single-select over the live SongList. Free text is never accepted. */
export function SongSelect({ id, label, hint, role, value, invalid, library, onChange, onClear, action }: Props) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const errorId = `${id}-error`

  const selected = value ? library.find(value) : undefined
  const unknown = !!value && !selected && library.status !== 'loading' && library.songs.length > 0

  const openList = () => {
    setOpen(true)
    library.refresh()
  }
  const close = () => {
    setOpen(false)
    triggerRef.current?.focus()
  }

  return (
    <div>
      <div className="mb-1.5 flex min-h-5 items-center justify-between gap-2">
        <FieldLabel htmlFor={id} label={label} hint={hint} role={role} />
        {action}
      </div>

      <div className="relative">
        <button
          ref={triggerRef}
          id={id}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorId : undefined}
          onClick={() => (open ? close() : openList())}
          onKeyDown={(e) => {
            if (!open && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault()
              openList()
            }
          }}
          className={
            'flex h-11 w-full items-center rounded-md border bg-surface pl-3 text-left text-[15px] transition-colors ' +
            'focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/25 sm:h-10 sm:text-sm ' +
            (value ? 'pr-16 ' : 'pr-9 ') +
            (invalid ? 'border-danger focus-visible:border-danger' : 'border-control hover:border-faint focus-visible:border-accent')
          }
        >
          <span className={`truncate ${value ? 'text-ink' : 'text-faint'}`}>{value ? displaySongTitle(value) : 'Select a song…'}</span>
        </button>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-faint"
          strokeWidth={1.75}
        />
        {value && (
          <button
            type="button"
            onClick={onClear}
            aria-label={`Clear ${label}${hint ? ` (${hint})` : ''}`}
            title="Clear"
            className="absolute right-8 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded text-faint transition-colors hover:bg-raised hover:text-ink"
          >
            <X className="size-4" strokeWidth={1.75} />
          </button>
        )}

        {open && (
          <SongPicker
            label={hint ? label + ' · ' + hint : label}
            library={library}
            selected={selected?.title}
            close={close}
            choose={(title) => { onChange(title); close() }}
          />
        )}
      </div>

      {selected && (
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
          <UsageLine song={selected} />
          <SongLinks song={selected} />
        </p>
      )}
      {unknown && !invalid && (
        <p className="mt-1.5 text-[13px] text-notice-ink">Not in the current SongList. Choose the song again.</p>
      )}
      {invalid && (
        <p id={errorId} className="mt-1.5 text-[13px] text-danger">
          {value ? 'Not in the current SongList. Choose the song again.' : 'Choose a song.'}
        </p>
      )}
    </div>
  )
}
