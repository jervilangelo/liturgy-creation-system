import { useEffect, useState } from 'react'
import { serviceReviewRepository } from '../../services/serviceReviewRepository'
import type { ServiceReview, ReviewSummary } from '../../types/serviceReview'
import { lastCompletedSunday } from '../../utils/serviceReview'
import { formatServiceDate } from '../../utils/dateUtils'
import { navigate } from '../../lib/router'
import { MeetingMinutes } from '../service-review/MeetingMinutes'
import { CopyMOM } from '../service-review/CopyMOM'

const repo = serviceReviewRepository()
/** `focus`: the liturgy element the passage was opened from (e.g. "Sermon"); its feedback is shown first. */
export function PreviousMinutes({ focus = null }: { focus?: string | null } = {}) {
  const [date,setDate] = useState('')
  const [record,setRecord] = useState<ServiceReview | null>()
  const [query,setQuery] = useState('')
  const [rows,setRows] = useState<ReviewSummary[]>([])
  const [more,setMore] = useState(false)
  const [search,setSearch] = useState('')
  const [error,setError] = useState('')
  const [attempt,retry] = useState(0)
  const sunday = lastCompletedSunday()
  useEffect(() => {
    let active = true
    const t = setTimeout(() => {
      const request = date ? repo.get(date) : repo.latestFinalized(sunday)
      request.then((r) => {
        if (active) setRecord(r?.status === 'finalized' && r.serviceDate <= sunday ? r : null)
      }).catch(() => { if (active) setError('Could not load the minutes.') })
    },0)
    return () => { active = false; clearTimeout(t) }
  }, [date, sunday, attempt])
  useEffect(() => {
    let active = true
    const t = setTimeout(() => {
      repo.history({keyword:query,finalizedThrough:sunday}).then((result) => {
        if (active) { setRows(result.rows); setMore(result.more) }
      }).catch(() => { if (active) setError('Could not search reviews.') })
    },300)
    return () => { active = false; clearTimeout(t) }
  },[query,sunday,attempt])
  const select = (next:string) => {
    setDate(next)
    if (next !== date) setRecord(undefined)
    setSearch('')
  }
  return <div className="review-companion space-y-3">
    <input className="study-input w-full" type="search" placeholder="Search finalized reviews" aria-label="Search finalized reviews"
      value={query} onChange={e=>setQuery(e.target.value)} />
    <select aria-label="Previous service date" className="study-input w-full" value={date} onChange={e=>select(e.target.value)}>
      <option value="">Latest finalized review</option>
      {rows.map(r=><option key={r.serviceDate} value={r.serviceDate}>{formatServiceDate(r.serviceDate)}</option>)}
    </select>
    {query && !rows.length && <p>No matching reviews.</p>}
    {more && <button className="study-btn" onClick={async()=>{
      try {
        const result=await repo.history({keyword:query,finalizedThrough:sunday},rows.length)
        setRows([...rows,...result.rows]);setMore(result.more)
      } catch { setError('Could not load more reviews.') }
    }}>More dates</button>}
    {error ? <p role="alert">{error} <button className="study-btn" onClick={()=>{setError('');retry(attempt+1)}}>Retry</button></p>
      : record === undefined ? <p role="status" className="study-loading">Loading minutes…</p> : !record ? <p>No finalized review available through {formatServiceDate(sunday)}.</p> :
      <>
        {!date && record.serviceDate !== sunday && <p className="text-muted">No finalized minutes for {formatServiceDate(sunday)}. Showing {formatServiceDate(record.serviceDate)}.</p>}
        <input className="study-input w-full" type="search" placeholder="Find in these minutes" aria-label="Find in these minutes" value={search} onChange={e=>setSearch(e.target.value)} />
        <MeetingMinutes key={record.id} review={record} search={search} priority={focus} startCollapsed/>
        <div className="flex flex-wrap gap-2">
          <CopyMOM review={record}/>
          <button className="study-btn" onClick={()=>navigate('review','?date='+record.serviceDate)}>Open Service Review</button>
        </div>
      </>}
  </div>
}
