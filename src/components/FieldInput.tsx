import { ChevronDown, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { isVolunteerRole, optionsFor, useVolunteerLists } from '../services/volunteers'
import type { FieldDefinition } from '../types/liturgy'

interface Props {
  field: FieldDefinition
  /** Overrides the form label, e.g. when a template uses a different wording. */
  label?: string
  value: string
  invalid?: boolean
  /** A small control shown at the right of the label row (e.g. View passage). */
  action?: ReactNode
  onChange: (value: string) => void
  onClear: () => void
  /** List members declared unavailable for this date: shown, labelled and not selectable. */
  unavailable?: ReadonlySet<string>
  /** Shown under the field, e.g. a rotation suggestion or an availability conflict. */
  note?: ReactNode
}

const controlBase =
  'h-11 w-full rounded-md border bg-surface text-[15px] text-ink transition-colors ' +
  'focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-accent/25 sm:h-10 sm:text-sm '

export function FieldInput({ field, label, value, invalid = false, action, onChange, onClear, unavailable, note }: Props) {
  const id = `field-${field.id}`
  const errorId = `${id}-error`
  const state = invalid ? 'border-danger ' : 'border-control hover:border-faint focus:border-accent '
  const a11y = { 'aria-invalid': invalid || undefined, 'aria-describedby': invalid ? errorId : undefined }
  const name = label ?? field.formLabel
  const lists = useVolunteerLists() // the person lists can change while the page is open
  const options = field.kind === 'select' && field.list ? optionsFor(field.list) : []
  // Someone saved in an assignment but no longer listed (deactivated in the Admin Console) stays shown.
  const stale = !!field.list && isVolunteerRole(field.list) && !!value && !options.includes(value)
  const hasValue = value !== ''

  const clearButton = hasValue && (
    <button
      type="button"
      onClick={onClear}
      aria-label={`Clear ${name}${field.hint ? ` (${field.hint})` : ''}`}
      title="Clear"
      className={
        'absolute top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded text-faint ' +
        'transition-colors hover:bg-raised hover:text-ink ' +
        (field.kind === 'select' ? 'right-8' : 'right-1.5')
      }
    >
      <X className="size-4" strokeWidth={1.75} />
    </button>
  )

  return (
    <div>
      <div className="mb-1.5 flex min-h-5 flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <label htmlFor={id} className="flex items-baseline gap-2 text-sm font-medium">
          {name}
          {field.hint && <span className="text-xs font-normal text-faint">{field.hint}</span>}
        </label>
        {action}
      </div>
      <div className="relative">
        {field.kind === 'text' ? (
          <input
            id={id}
            type="text"
            value={value}
            placeholder={field.placeholder}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => onChange(e.target.value)}
            {...a11y}
            className={`${controlBase}${state}pl-3 pr-10 placeholder:text-faint`}
          />
        ) : (
          <>
            <select
              id={id}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              {...a11y}
              className={`${controlBase}${state}cursor-pointer appearance-none pl-3 ${hasValue ? 'pr-16' : 'pr-9 text-faint'}`}
            >
              <option value="">Select…</option>
              {stale && <option value={value} className="text-ink">{value} · No longer listed</option>}
              {options.map((option) => (
                <option key={option} value={option} className="text-ink" disabled={unavailable?.has(option)}>
                  {unavailable?.has(option) ? `${option} · Unavailable` : option}
                </option>
              ))}
            </select>
            <ChevronDown
              aria-hidden="true"
              className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-faint"
              strokeWidth={1.75}
            />
          </>
        )}
        {clearButton}
      </div>
      {lists.stale && field.list === 'serviceLeader' && (
        <p className="mt-1.5 text-[13px] text-muted">The dropdown lists couldn’t refresh, so the last lists saved on this device are shown.</p>
      )}
      {stale && (
        <p className="mt-1.5 text-[13px] text-notice-ink">
          {value} is no longer listed for this role. Review this assignment; it is kept until you change it.
        </p>
      )}
      {note}
      {invalid && (
        <p id={errorId} className="mt-1.5 text-[13px] text-danger">
          {field.kind === 'select' ? 'Choose an option.' : 'Required.'}
        </p>
      )}
    </div>
  )
}
