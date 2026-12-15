import { ChevronDown, X } from 'lucide-react'
import { LISTS } from '../config/assignments'
import type { FieldDefinition } from '../types/liturgy'

interface Props {
  field: FieldDefinition
  /** Overrides the form label, e.g. when a template uses a different wording. */
  label?: string
  value: string
  onChange: (value: string) => void
  onClear: () => void
}

const controlBase =
  'h-11 w-full rounded-md border border-control bg-surface text-[15px] text-ink transition-colors ' +
  'hover:border-faint focus:border-accent focus:outline-none focus-visible:outline-none ' +
  'focus:ring-2 focus:ring-accent/25 sm:h-10 sm:text-sm'

export function FieldInput({ field, label, value, onChange, onClear }: Props) {
  const id = `field-${field.id}`
  const name = label ?? field.formLabel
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
      <label htmlFor={id} className="mb-1.5 flex items-baseline gap-2 text-sm font-medium">
        {name}
        {field.hint && <span className="text-xs font-normal text-faint">{field.hint}</span>}
      </label>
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
            className={`${controlBase} pl-3 pr-10 placeholder:text-faint`}
          />
        ) : (
          <>
            <select
              id={id}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              className={`${controlBase} cursor-pointer appearance-none pl-3 ${hasValue ? 'pr-16' : 'pr-9 text-faint'}`}
            >
              <option value="">Select…</option>
              {LISTS[field.list!].map((option) => (
                <option key={option} value={option} className="text-ink">
                  {option}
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
    </div>
  )
}
