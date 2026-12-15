import type { ServiceReview } from '../../types/serviceReview'
import { formatServiceDate } from '../../utils/dateUtils'
import { filledSections, meetingLabel } from '../../utils/serviceReview'

/**
 * The minutes, read-only, set for reading: meeting details, attendees, then each non-empty
 * section with its points. `print` renders the A4 version used by Print / Save as PDF.
 */
export function MeetingMinutes({ review, print = false }: { review: ServiceReview; print?: boolean }) {
  const sections = filledSections(review.sections)
  return (
    <article className={print ? 'text-[11pt] leading-relaxed text-black' : ''}>
      {print && <h1 className="mb-3 text-[18pt] font-semibold">Service Review</h1>}
      <dl className={`grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 ${print ? '' : 'text-sm'}`}>
        <dt className="text-muted print:text-black">Service date</dt>
        <dd className="font-medium">{formatServiceDate(review.serviceDate)}</dd>
        <dt className="text-muted print:text-black">Meeting</dt>
        <dd>{meetingLabel(review) || '—'}</dd>
        <dt className="text-muted print:text-black">Attendees</dt>
        <dd>{review.attendees.length ? review.attendees.join(', ') : '—'}</dd>
      </dl>

      {sections.length === 0 ? (
        <p className="mt-6 text-sm text-muted">No points recorded yet.</p>
      ) : (
        <div className={print ? 'mt-5 space-y-4' : 'mt-6 space-y-5'}>
          {sections.map((s) => (
            <section key={s.id} className="break-inside-avoid-page">
              <h3 className={print ? 'mb-1 text-[12pt] font-semibold' : 'mb-1.5 text-[15px] font-semibold'}>{s.title || 'Notes'}</h3>
              <ul className={`list-disc space-y-1.5 pl-5 ${print ? '' : "font-['Lora',Georgia,serif] text-[15.5px] leading-[1.7] text-ink"}`}>
                {s.items.map((i) => (
                  <li key={i.id} className="whitespace-pre-wrap break-inside-avoid">
                    {i.text.trim()}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </article>
  )
}
