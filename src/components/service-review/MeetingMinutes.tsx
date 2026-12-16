import type { ServiceReview } from '../../types/serviceReview'
import { formatServiceDate } from '../../utils/dateUtils'
import { meetingLabel } from '../../utils/serviceReview'

export function MeetingMinutes({ review, print = false }: { review: ServiceReview; print?: boolean }) {
  return (
    <article className={print ? 'text-[11pt] leading-relaxed text-black' : ''}>
      {print && <h1 className="mb-3 text-[18pt] font-semibold">Service Review</h1>}
      <dl className={`grid grid-cols-[auto_minmax(0,1fr)] wrap-anywhere gap-x-4 gap-y-1.5 ${print ? '' : 'text-sm'}`}>
        <dt className="text-muted print:text-black">Service date</dt>
        <dd className="font-medium">{formatServiceDate(review.serviceDate)}</dd>
        <dt className="text-muted print:text-black">Meeting</dt>
        <dd>{meetingLabel(review) || '—'}</dd>
        <dt className="text-muted print:text-black">Attendees</dt>
        <dd>{review.attendees.length ? review.attendees.join(', ') : '—'}</dd>
      </dl>

      {review.content.trim() ? (
        <div className="mt-5 border-t border-rule pt-5 text-base leading-7 whitespace-pre-wrap wrap-anywhere print:text-[11pt]">
          {review.content}
        </div>
      ) : (
        <p className="mt-5 text-sm text-muted">No minutes recorded yet.</p>
      )}
    </article>
  )
}
