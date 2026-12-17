import { BookOpen, CalendarDays, Check, Wine, Users, ChevronLeft, ChevronRight, TriangleAlert } from 'lucide-react'
import { TEMPLATE_ORDER, TEMPLATES } from '../config/templates'
import type { TemplateId } from '../types/liturgy'
import { addDays, detectTemplate, formatServiceDate, isSunday, weekdayName } from '../utils/dateUtils'

const templateIcons = { regular: CalendarDays, communion: Wine, cpp: Users, creed: BookOpen }

interface Props {
  date: string
  templateId: TemplateId
  templateOverridden: boolean
  onDateChange: (date: string) => void
  onTemplateChange: (id: TemplateId) => void
  /** Shown at the right of the heading (shared draft save status). */
  status?: React.ReactNode
  /** Locks the template choice (finalized liturgy). */
  locked?: boolean
}

const stepButton =
  'flex size-11 shrink-0 items-center justify-center rounded-md border border-control bg-surface text-muted ' +
  'transition-colors hover:border-faint hover:text-ink active:bg-raised sm:size-10'

export function ServiceSettings({ date, templateId, templateOverridden, onDateChange, onTemplateChange, status, locked = false }: Props) {
  const detected = detectTemplate(date)
  const sunday = isSunday(date)

  return (
    <section aria-labelledby="service-heading" className="rounded-lg border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="service-heading" className="text-base font-semibold">
          Service
        </h2>
        {status}
      </div>

      <div className="mt-4">
        <label htmlFor="service-date" className="mb-1.5 block text-sm font-medium">
          Date
        </label>
        <div className="flex gap-2">
          <button type="button" className={stepButton} onClick={() => onDateChange(addDays(date, -7))} aria-label="Previous week">
            <ChevronLeft className="size-4" strokeWidth={1.75} />
          </button>
          <input
            id="service-date"
            type="date"
            value={date}
            required
            onChange={(e) => e.target.value && onDateChange(e.target.value)}
            className="h-11 min-w-0 flex-1 rounded-md border border-control bg-surface px-3 text-[15px] tabular-nums transition-colors hover:border-faint focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 sm:h-10 sm:text-sm"
          />
          <button type="button" className={stepButton} onClick={() => onDateChange(addDays(date, 7))} aria-label="Next week">
            <ChevronRight className="size-4" strokeWidth={1.75} />
          </button>
        </div>
        {sunday && <p className="mt-2 text-[13px] text-muted">Sunday, {formatServiceDate(date)}</p>}
        {!sunday && (
          <p
            role="status"
            className="mt-2 flex items-start gap-2 rounded-md border border-notice-line bg-notice-bg px-3 py-2 text-[13px] text-notice-ink"
          >
            <TriangleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" strokeWidth={2} />
            {formatServiceDate(date)} is a {weekdayName(date)}, not a Sunday. Check the date, or pick a template below.
          </p>
        )}
      </div>

      <fieldset className="mt-5" disabled={locked}>
        <legend className="mb-1.5 text-sm font-medium">Template</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {TEMPLATE_ORDER.map((id) => {
            const Icon = templateIcons[id]
            const t = TEMPLATES[id]
            const checked = id === templateId
            return (
              <label
                key={id}
                className={
                  'template-option relative flex cursor-pointer flex-col rounded-md border px-3 py-2.5 transition-colors ' +
                  'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/40 ' +
                  (checked ? 'border-ink bg-surface' : 'border-line bg-ground hover:border-control')
                }
              >
                <input
                  type="radio"
                  name="template"
                  value={id}
                  checked={checked}
                  onChange={() => onTemplateChange(id)}
                  className="sr-only"
                />
                <Icon className="template-icon" size={19} strokeWidth={1.75} aria-hidden="true" />
                {checked && <Check className="template-check" size={19} strokeWidth={2.4} aria-hidden="true" />}
                <span className="text-sm font-medium">{t.name}</span>
                <span className="mt-0.5 text-xs text-muted">
                  {id === detected && sunday ? 'Matches this date' : t.description}
                </span>
              </label>
            )
          })}
        </div>
        {templateOverridden && (
          <p className="mt-2 text-[13px] text-muted">
            Chosen manually. This date would use {TEMPLATES[detected].name}.{' '}
            <button
              type="button"
              onClick={() => onTemplateChange(detected)}
              className="font-medium text-accent underline underline-offset-2 hover:text-ink"
            >
              Use {TEMPLATES[detected].name}
            </button>
          </p>
        )}
      </fieldset>
    </section>
  )
}
