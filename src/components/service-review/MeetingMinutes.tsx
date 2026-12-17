import { useId, useMemo, useState } from 'react'
import type { ServiceReview } from '../../types/serviceReview'
import { formatServiceDate } from '../../utils/dateUtils'
import { meetingLabel } from '../../utils/serviceReview'
import { parseMOM, sectionText } from '../../utils/parseMOM'
import { copyText } from '../../utils/clipboard'
import { ChevronDown } from 'lucide-react'

const action = 'min-h-10 rounded px-2 text-[13px] font-medium text-accent hover:bg-raised'

/**
 * `first`: sections whose title matches are listed first, others keep their order. Display
 * only; the minutes and their parsing are unchanged.
 */
export function MeetingMinutes({ review, print = false, search = '', first }: { review: ServiceReview; print?: boolean; search?: string; first?: RegExp }) {
  const parsed = useMemo(() => parseMOM(review.content), [review.content])
  const mom = useMemo(
    () => (first ? { ...parsed, sections: [...parsed.sections.filter((s) => first.test(s.title)), ...parsed.sections.filter((s) => !first.test(s.title))] } : parsed),
    [parsed, first],
  )
  const [closed, setClosed] = useState<number[]>([])
  const [notice, setNotice] = useState('')
  const id = useId()
  const names = mom.attendees.length ? mom.attendees : review.attendees
  const q = search.trim().toLowerCase()
  const matches = (s: string) => s.toLowerCase().includes(q)
  return (
    <article className="wrap-anywhere text-base leading-7 print:text-[11pt]">
      {print && <h1 className="mb-3 text-[18pt] font-semibold">Service Review</h1>}
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
        <dt className="text-muted">Service date</dt>
        <dd className="font-medium">{mom.dateText || formatServiceDate(review.serviceDate)}</dd>
        <dt className="text-muted">Meeting</dt>
        <dd>{meetingLabel(review) || '—'}</dd>
        <dt className="text-muted">Attendees</dt>
        <dd className="flex flex-wrap gap-1">{names.length ? names.map((n,i) =>
          <span key={i} className="rounded bg-raised px-2 py-0.5 text-[13px]">{n}</span>) : '—'}</dd>
      </dl>
      {!print && mom.sections.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-1 border-y border-rule py-1">
          <button className={action} onClick={() => setClosed([])}>Expand All</button>
          <button className={action} onClick={() => setClosed(mom.sections.map((_,i) => i))}>Collapse All</button>
          {mom.sections.length > 3 && !q && <select aria-label="Jump to section" value="" className="h-10 min-w-0 max-w-full flex-1 bg-surface text-sm" onChange={(e) => {
            const index = Number(e.target.value)
            setClosed(closed.filter((i) => i !== index))
            requestAnimationFrame(() => document.getElementById(id + index)?.scrollIntoView({ block: 'start' }))
          }}>
            <option disabled value="">Jump to…</option>
            {mom.sections.map((section,i) => <option key={i} value={i}>{section.title}</option>)}
          </select>}
        </div>
      )}
      {notice && <p role="status" className="text-sm text-accent">{notice}</p>}
      {mom.lead && matches(mom.lead) && <p className="mt-4 whitespace-pre-wrap">{mom.lead}</p>}
      {q && !matches(review.content) && <p className="mt-4 text-muted">No matching text.</p>}
      {!review.content.trim() && <p className="mt-4 text-muted">No minutes recorded yet.</p>}
      {mom.sections.map((s,i) => {
        const all = matches(s.title)
        const points = all ? s.points : s.points.filter(matches)
        if (!all && !points.length) return null
        const open = print || !closed.includes(i)
        return <section key={i} id={id + i} className="mt-4 scroll-mt-4">
          <h3 className="break-after-avoid font-semibold">
            {print ? s.title : <button type="button" aria-expanded={open} className="flex min-h-11 w-full items-center gap-2 text-left"
              onClick={() => setClosed(open ? [...closed,i] : closed.filter((x) => x !== i))}>
              <ChevronDown className={'size-4 shrink-0 transition-transform ' + (open ? '' : '-rotate-90')} />
              {s.title}<span className="ml-auto text-sm font-normal text-muted">{points.length}</span>
            </button>}
          </h3>
          {open && <>
            <ul className="list-disc space-y-1.5 pl-6">{points.map((p,j) =>
              <li key={j} className={'whitespace-pre-wrap ' + (/^\d+[.)]\s/.test(p) ? 'list-none' : '')}>{p}</li>)}</ul>
            {!print && <button type="button" className={action + ' ml-3'} onClick={() =>
              void copyText(sectionText({title:s.title,points})).then(() => setNotice(s.title + ' copied.'), () => setNotice('Could not copy. Select the text manually.'))}>Copy section</button>}
          </>}
        </section>
      })}
    </article>
  )
}
