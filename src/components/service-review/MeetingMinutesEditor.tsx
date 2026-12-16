import { Plus } from 'lucide-react'
import { useState } from 'react'
import type { ServiceReview } from '../../types/serviceReview'
import { formatServiceDate } from '../../utils/dateUtils'
import { move, newSection, updateSection } from '../../utils/serviceReview'
import { ConfirmDialog } from '../ConfirmDialog'
import { AttendeesInput } from './AttendeesInput'
import { ReviewSection } from './ReviewSection'

const input =
  'h-11 w-full rounded-md border bg-surface px-3 text-[15px] focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 sm:h-10 sm:text-sm'

interface Props {
  review: ServiceReview
  onChange: (r: ServiceReview) => void
  /** Fields to highlight after a failed finalize. */
  missing: string[]
}

/** Structured minutes: meeting information, attendees, then ordered, editable sections. */
export function MeetingMinutesEditor({ review, onChange, missing }: Props) {
  const [removing, setRemoving] = useState<string | null>(null)
  const set = (change: Partial<ServiceReview>) => onChange({ ...review, ...change })
  const removingSection = review.sections.find((s) => s.id === removing)

  return (
    <div>
      <fieldset>
        <legend className="text-sm font-semibold">Meeting</legend>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          <div>
            <p className="mb-1.5 text-sm font-medium">Service date</p>
            <p className="flex h-11 items-center text-[15px] text-muted sm:h-10 sm:text-sm">{formatServiceDate(review.serviceDate)}</p>
          </div>
          <div>
            <label htmlFor="review-meeting-date" className="mb-1.5 block text-sm font-medium">
              Meeting date
            </label>
            <input
              id="review-meeting-date"
              type="date"
              value={review.meetingDate}
              onChange={(e) => set({ meetingDate: e.target.value })}
              className={`${input} ${missing.includes('meeting date') ? 'border-danger' : 'border-control'}`}
            />
          </div>
          <div>
            <label htmlFor="review-meeting-time" className="mb-1.5 block text-sm font-medium">
              Meeting time
            </label>
            <input
              id="review-meeting-time"
              type="time"
              value={review.meetingTime}
              onChange={(e) => set({ meetingTime: e.target.value })}
              className={`${input} ${missing.includes('meeting time') ? 'border-danger' : 'border-control'}`}
            />
          </div>
        </div>
        <label htmlFor="review-attendees" className="mt-4 mb-1.5 block text-sm font-medium">
          Attendees
        </label>
        <AttendeesInput value={review.attendees} onChange={(attendees) => set({ attendees })} invalid={missing.includes('at least one attendee')} />
      </fieldset>

      <div className="mt-6 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-sm font-semibold">Review sections</h3>
        <p className="text-[12px] text-muted">Empty sections are left out of the minutes. Ctrl+Enter adds a point.</p>
      </div>
      {missing.includes('at least one point in a section') && (
        <p className="mt-2 text-[13px] text-danger">Add at least one point before finalizing.</p>
      )}
      <div className="mt-3 space-y-3">
        {review.sections.map((s, i) => (
          <ReviewSection
            key={s.id}
            section={s}
            index={i}
            count={review.sections.length}
            onChange={(next) => set({ sections: updateSection(review.sections, s.id, next) })}
            onMove={(d) => set({ sections: move(review.sections, i, d) })}
            onRemove={() => (s.items.some((x) => x.text.trim()) ? setRemoving(s.id) : set({ sections: review.sections.filter((x) => x.id !== s.id) }))}
          />
        ))}
      </div>
      <button
        type="button"
        onClick={() => {
          const s = newSection()
          set({ sections: [...review.sections, s] })
          requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`[aria-label="Section ${review.sections.length + 1} title"]`)?.focus())
        }}
        className="mt-3 inline-flex h-10 items-center gap-1.5 rounded-md border border-dashed border-control px-3 text-sm font-medium text-ink hover:border-faint hover:bg-raised"
      >
        <Plus aria-hidden="true" className="size-4" strokeWidth={2} />
        Add section
      </button>

      <ConfirmDialog
        open={!!removingSection}
        title={`Remove “${removingSection?.title.trim() || 'Untitled section'}”?`}
        message="Its points will be removed from this review."
        confirmLabel="Remove Section"
        onConfirm={() => {
          set({ sections: review.sections.filter((x) => x.id !== removing) })
          setRemoving(null)
        }}
        onCancel={() => setRemoving(null)}
      />
    </div>
  )
}
