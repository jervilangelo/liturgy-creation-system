import { useEffect, useId, useRef, useState } from 'react'
import { EDITOR_NAMES } from '../../collab/identity'
import { primaryButton, secondaryButton } from '../ActionButtons'

interface Props {
  open: boolean
  current: string | null
  onSave: (name: string) => void
  /** Present when a name already exists (changing it); absent on first open. */
  onCancel?: () => void
}

const OTHER = '__other'

/** Who is planning on this device? Shown to others in presence and editing indicators. */
export function EditorNameDialog({ open, current, onSave, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const known = (EDITOR_NAMES as readonly string[]).includes(current ?? '')
  const [choice, setChoice] = useState<string>(current ? (known ? current : OTHER) : '')
  const [custom, setCustom] = useState(known ? '' : (current ?? ''))

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  const name = choice === OTHER ? custom.trim() : choice
  const option = (value: string, label: string) => (
    <label
      key={value}
      className={
        'flex h-10 cursor-pointer items-center rounded-md border px-3 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/40 ' +
        (choice === value ? 'border-ink bg-surface font-medium' : 'border-line bg-ground hover:border-control')
      }
    >
      <input type="radio" name="editor-name" value={value} checked={choice === value} onChange={() => setChoice(value)} className="sr-only" />
      {label}
    </label>
  )

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        onCancel?.()
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg bg-surface p-5 text-ink shadow-[0_12px_32px_rgba(0,0,0,0.14)] backdrop:bg-black/30"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (name) onSave(name)
        }}
      >
        <h2 id={titleId} className="text-base font-semibold">
          Who is planning?
        </h2>
        <p className="mt-1 text-sm text-muted">
          Your name shows other planners who is online and editing. It is remembered on this device.
        </p>
        <fieldset className="mt-4">
          <legend className="sr-only">Your name</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {EDITOR_NAMES.map((n) => option(n, n))}
            {option(OTHER, 'Other')}
          </div>
        </fieldset>
        {choice === OTHER && (
          <div className="mt-4">
            <label htmlFor="editor-custom" className="mb-1.5 block text-sm font-medium">
              Your name
            </label>
            <input
              id="editor-custom"
              autoFocus
              maxLength={40}
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              className="h-11 w-full rounded-md border border-control bg-surface px-3 text-[15px] focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 sm:h-10 sm:text-sm"
            />
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2">
          {onCancel && (
            <button type="button" className={secondaryButton} onClick={onCancel}>
              Cancel
            </button>
          )}
          <button type="submit" className={`${primaryButton} disabled:opacity-50`} disabled={!name}>
            Continue
          </button>
        </div>
      </form>
    </dialog>
  )
}
