import { Check } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { usePlanners } from '../../services/planners'
import { primaryButton, secondaryButton } from '../ActionButtons'
import { Avatar } from '../Avatar'

interface Props {
  open: boolean
  current: string | null
  onSave: (name: string) => void
  /** Present when a name already exists (changing it); absent on first open. */
  onCancel?: () => void
  /** Why the dialog opened on its own, such as a remembered profile that was deactivated. */
  notice?: string | null
}

const OTHER = '__other'

/** Who is planning on this device? Shown to others in presence and editing indicators. */
export function EditorNameDialog({ open, current, onSave, onCancel, notice }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const planners = usePlanners()
  const profile = planners.find(current)
  const known = !!profile && profile.active
  // A remembered profile that was deactivated is not preselected: the planner chooses again.
  const [choice, setChoice] = useState<string>(current ? (known ? profile!.name : profile ? '' : OTHER) : '')
  const [custom, setCustom] = useState(current && !profile ? current : '')

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  const name = choice === OTHER ? custom.trim() : choice
  const option = (value: string, label: string, picture: string | null, generic = false) => (
    <label key={value} className={'planner-option' + (choice === value ? ' is-selected' : '')}>
      <input type="radio" name="editor-name" value={value} checked={choice === value} onChange={() => setChoice(value)} className="sr-only" />
      <Avatar name={label} src={picture} size={32} generic={generic} />
      <span className="planner-option-name">{label}</span>
      <span className="planner-option-check" aria-hidden="true">{choice === value && <Check size={13} strokeWidth={2.5} />}</span>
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
      className="planner-dialog m-auto w-[calc(100%-2rem)] max-w-[30rem] rounded-lg bg-surface p-5 text-ink shadow-[0_12px_32px_rgba(0,0,0,0.14)] backdrop:bg-black/30"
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
        {notice && <p className="mt-3 rounded-md border border-notice-line bg-notice-bg px-3 py-2 text-[13px] text-notice-ink">{notice}</p>}
        <fieldset className="mt-4">
          <legend className="sr-only">Your name</legend>
          <div className="planner-options">
            {planners.active.map((p) => option(p.name, p.name, planners.picture(p.name)))}
            {option(OTHER, 'Other', null, true)}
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
