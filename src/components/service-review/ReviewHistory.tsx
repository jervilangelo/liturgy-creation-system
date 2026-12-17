import { ChevronRight, Search, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { StartupStatus } from '../LoadingScreen'
import type { HistoryFilter, ServiceReviewRepository } from '../../services/serviceReviewRepository'
import type { ReviewSummary } from '../../types/serviceReview'
import { formatServiceDate } from '../../utils/dateUtils'
import { secondaryButton } from '../ActionButtons'
import { Bar, Skeleton } from '../Skeleton'
import { reviewStamp } from '../../utils/serviceReview'

const input =
  'h-11 w-full rounded-md border border-control bg-surface text-[15px] placeholder:text-faint focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 sm:h-10 sm:text-sm'

export function StatusPill({ status }: { status: ReviewSummary['status'] }) {
  return status === 'finalized' ? (
    <span className="inline-flex h-6 items-center rounded bg-accent-soft px-2 text-[12px] font-medium text-accent">Finalized</span>
  ) : (
    <span className="inline-flex h-6 items-center rounded bg-raised px-2 text-[12px] font-medium text-muted">Draft</span>
  )
}

/** Whole years, then each month, for the last two years (newest first). */
function periodOptions() {
  const now = new Date()
  const year = now.getFullYear()
  const opts: { value: string; label: string }[] = [year, year - 1].map((y) => ({ value: String(y), label: `All of ${y}` }))
  for (let i = 0; i < 24; i++) {
    const d = new Date(year, now.getMonth() - i, 1)
    const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    opts.push({ value, label: d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) })
  }
  return opts
}

/** Every review, newest first, searchable by keyword and attendee, filterable by month. */
export function ReviewHistory({ repo, onOpen, onStartup }: {
  repo: ServiceReviewRepository
  onOpen: (date: string) => void
  onStartup?: (status: StartupStatus) => void
}) {
  const [keyword, setKeyword] = useState('')
  const [attendee, setAttendee] = useState('')
  const [period, setPeriod] = useState('')
  const [filter, setFilter] = useState<HistoryFilter>({})
  const [rows, setRows] = useState<ReviewSummary[] | null>(null)
  const [more, setMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)

  useEffect(() => {
    onStartup?.(error ? 'failed' : rows ? 'ready' : 'loading')
  }, [onStartup, error, rows])

  // Search after a short pause in typing.
  useEffect(() => {
    const t = window.setTimeout(() => setFilter({ keyword, attendee, period }), 350)
    return () => window.clearTimeout(t)
  }, [keyword, attendee, period])

  useEffect(() => {
    let live = true
    repo
      .history(filter, 0)
      .then((r) => live && (setRows(r.rows), setMore(r.more), setError(null)))
      .catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [filter, repo])

  const loadMore = async () => {
    if (!rows) return
    setLoadingMore(true)
    try {
      const r = await repo.history(filter, rows.length)
      setRows([...rows, ...r.rows])
      setMore(r.more)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoadingMore(false)
    }
  }

  const filtered = !!(filter.keyword || filter.attendee || filter.period)

  return (
    <section aria-labelledby="history-heading" className="rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-rule px-4 py-3.5 sm:px-5">
        <h2 id="history-heading" className="text-base font-semibold">
          Review history
        </h2>
        {rows && rows[0] && !filtered && (
          <button type="button" onClick={() => onOpen(rows[0].serviceDate)} className="text-[13px] font-medium text-accent hover:text-ink">
            Open latest review
          </button>
        )}
      </div>

      <div className="grid gap-3 border-b border-rule px-4 py-4 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,0.8fr)] sm:px-5">
        <div className="relative">
          <label htmlFor="history-keyword" className="sr-only">
            Search the minutes
          </label>
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" strokeWidth={1.75} />
          <input id="history-keyword" value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="Search the minutes" className={`${input} pl-9 pr-9`} />
          {keyword && (
            <button type="button" onClick={() => setKeyword('')} aria-label="Clear search" className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded text-faint hover:bg-raised hover:text-ink">
              <X className="size-4" strokeWidth={1.75} />
            </button>
          )}
        </div>
        <div>
          <label htmlFor="history-attendee" className="sr-only">
            Attendee
          </label>
          <input id="history-attendee" value={attendee} onChange={(e) => setAttendee(e.target.value)} placeholder="Attendee" className={`${input} px-3`} />
        </div>
        <div>
          <label htmlFor="history-month" className="sr-only">
            Month
          </label>
          <select id="history-month" value={period} onChange={(e) => setPeriod(e.target.value)} className={`${input} cursor-pointer px-3`}>
            <option value="">Any month</option>
            {periodOptions().map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div aria-live="polite">
        {error && <p className="px-5 py-6 text-sm text-danger">Could not load the history: {error}</p>}
        {!rows && !error && (
          <Skeleton label="Loading reviews…" className="px-5 py-4">
            {Array.from({ length: 5 }, (_, i) => (
              <span key={i} className="skeleton-group skeleton-row">
                <Bar w={`${46 - (i % 3) * 8}%`} />
                <Bar w="28%" h={9} />
              </span>
            ))}
          </Skeleton>
        )}
        {rows && rows.length === 0 && (
          <p className="px-5 py-8 text-sm text-muted">{filtered ? 'No reviews match these filters.' : 'No service reviews yet.'}</p>
        )}
        {rows && rows.length > 0 && (
          <ul className="divide-y divide-rule">
            {rows.map((r) => (
              <li key={r.serviceDate}>
                <button type="button" onClick={() => onOpen(r.serviceDate)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-ground sm:px-5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{formatServiceDate(r.serviceDate)}</span>
                      <StatusPill status={r.status} />
                    </div>
                    <p className="mt-1 text-[13px] text-muted">
                      {[
                        r.meetingDate && `Meeting ${formatServiceDate(r.meetingDate)}`,
                        r.preacher && `Preacher: ${r.preacher}`,
                        `${r.attendees} ${r.attendees === 1 ? 'attendee' : 'attendees'}`,
                        `Updated ${reviewStamp(r.updatedAt)}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-faint" strokeWidth={1.75} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {more && (
          <div className="border-t border-rule px-4 py-3 sm:px-5">
            <button type="button" onClick={() => void loadMore()} disabled={loadingMore} className={`${secondaryButton} w-full`}>
              {loadingMore ? 'Loading…' : 'Load more'}
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
