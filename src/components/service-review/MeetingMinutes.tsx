import { useId, useMemo, useState } from 'react'
import type { ServiceReview } from '../../types/serviceReview'
import { formatServiceDate } from '../../utils/dateUtils'
import { meetingLabel } from '../../utils/serviceReview'
import { addSection, mergeWithPrevious, movePoint, parseMOM, promotePoint, removePoint, renameSection, sectionText } from '../../utils/parseMOM'
import { copyText } from '../../utils/clipboard'
import { ChevronDown, Heading, Merge, Pencil, Plus, Trash2, Undo2 } from 'lucide-react'

const action = 'min-h-10 rounded px-2 text-[13px] font-medium text-accent hover:bg-raised'
/** Whether a minutes section is about the given liturgy element (Sermon also matches Preaching). */
function sectionMatches(title: string, element: string | null): boolean {
  if (!element) return false
  const t = title.toLowerCase()
  const e = element.toLowerCase().replace(/\s*passage$/, '')
  if (/sermon|preach/.test(e)) return /sermon|preach/.test(t)
  if (e === 'scripture reading') return /^scripture read/.test(t)
  if (e.startsWith('call to worship')) return t.startsWith('call to worship')
  return t === e || t.startsWith(e)
}
const tool = 'inline-grid size-8 shrink-0 place-items-center rounded text-muted hover:bg-raised hover:text-ink focus-visible:outline-2 focus-visible:outline-accent'

/**
 * The minutes as sections, in the order they were written. With `onEdit` (the editor), sections can
 * be corrected: each correction is a small edit to the saved text itself, so the text stays the
 * one record and nothing needs pasting again.
 */
export function MeetingMinutes({ review, print = false, search = '', onEdit, priority = null, startCollapsed = false }: {
  review: ServiceReview
  print?: boolean
  search?: string
  onEdit?: (content: string) => void
  /** A liturgy element (e.g. "Sermon"); matching sections open first, the others start collapsed. */
  priority?: string | null
  /** Start with sections collapsed (except the priority ones), as in the Study Area panel. */
  startCollapsed?: boolean
}) {
  const mom = useMemo(() => parseMOM(review.content), [review.content])
  const [closed, setClosed] = useState<number[]>(() => {
    if (!startCollapsed && !priority) return []
    const hit = mom.sections.map((s, i) => (sectionMatches(s.title, priority) ? i : -1)).filter((i) => i >= 0)
    return mom.sections.map((_, i) => i).filter((i) => !hit.includes(i) && (startCollapsed || hit.length > 0))
  })
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState(false)
  const [renaming, setRenaming] = useState<{ index: number; value: string } | null>(null)
  const [adding, setAdding] = useState('')
  const [undo, setUndo] = useState<{ content: string; what: string } | null>(null)
  const id = useId()
  const names = mom.attendees.length ? mom.attendees : review.attendees
  const q = search.trim().toLowerCase()
  const matches = (s: string) => s.toLowerCase().includes(q)
  const canEdit = !!onEdit && !print && !q
  const apply = (next: string, what: string) => {
    if (!onEdit || next === review.content) return
    setUndo({ content: review.content, what })
    onEdit(next)
    setNotice('')
  }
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
      {!print && (mom.sections.length > 0 || canEdit) && (
        <div className="mt-4 flex flex-wrap items-center gap-1 border-y border-rule py-1">
          {mom.sections.length > 0 && <>
            <button type="button" className={action} onClick={() => setClosed([])}>Expand All</button>
            <button type="button" className={action} onClick={() => setClosed(mom.sections.map((_,i) => i))}>Collapse All</button>
          </>}
          {canEdit && <button type="button" className={action + ' inline-flex items-center gap-1.5'} aria-pressed={editing} onClick={() => { setEditing(!editing); setRenaming(null) }}>
            <Pencil aria-hidden="true" className="size-3.5" />{editing ? 'Done Editing' : 'Edit Sections'}
          </button>}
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
      {undo && canEdit && (
        <p role="status" className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
          {undo.what}
          <button type="button" className={action + ' inline-flex items-center gap-1'} onClick={() => { onEdit!(undo.content); setUndo(null) }}><Undo2 aria-hidden="true" className="size-3.5" />Undo</button>
        </p>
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
        const toggle = () => setClosed(open ? [...closed,i] : closed.filter((x) => x !== i))
        return <section key={i} id={id + i} className="mom-section mt-4 scroll-mt-4">
          <h3 className="break-after-avoid font-semibold">
            {print ? s.title : renaming?.index === i ? (
              <form className="flex min-h-11 items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (renaming.value.trim()) apply(renameSection(review.content, mom, i, renaming.value), `Renamed “${s.title}” to “${renaming.value.trim()}”.`); setRenaming(null) }}>
                <input autoFocus aria-label={`New name for ${s.title}`} value={renaming.value} maxLength={90} onChange={(e) => setRenaming({ index: i, value: e.target.value })}
                  className="h-9 min-w-0 flex-1 rounded-md border border-control bg-surface px-2 text-sm font-normal focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25" />
                <button type="submit" className={action}>Save</button>
                <button type="button" className={action} onClick={() => setRenaming(null)}>Cancel</button>
              </form>
            ) : (
              <span className="flex min-h-11 items-center gap-1">
                <button type="button" aria-expanded={open} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left" onClick={toggle}>
                  <ChevronDown aria-hidden="true" className={'size-4 shrink-0 transition-transform duration-200 ' + (open ? '' : '-rotate-90')} />
                  <span className="min-w-0">{s.title}</span>
                  <span className="ml-auto shrink-0 pl-2 text-sm font-normal tabular-nums text-muted" aria-label={`${points.length} ${points.length === 1 ? 'point' : 'points'}`}>{points.length}</span>
                </button>
                {editing && <>
                  <button type="button" className={tool} title="Rename section" aria-label={`Rename ${s.title}`} onClick={() => setRenaming({ index: i, value: s.title })}><Pencil className="size-3.5" /></button>
                  {i > 0 && <button type="button" className={tool} title="Merge into the section above" aria-label={`Merge ${s.title} into ${mom.sections[i - 1].title}`} onClick={() => apply(mergeWithPrevious(review.content, mom, i), `Merged “${s.title}” into “${mom.sections[i - 1].title}”.`)}><Merge className="size-3.5" /></button>}
                </>}
              </span>
            )}
          </h3>
          {open && <>
            <ul className="list-disc space-y-1.5 pl-6">{points.map((p,j) =>
              <li key={j} className={'whitespace-pre-wrap ' + (/^\d+[.)]\s/.test(p) ? 'list-none' : '')}>
                {editing ? (
                  <span className="mom-point-edit">
                    <span className="min-w-0 flex-1">{p}</span>
                    <span className="mom-point-tools">
                      <button type="button" className={tool} title="Make this a section heading" aria-label="Make this a section heading" onClick={() => apply(promotePoint(review.content, mom, i, j), 'Started a new section.')}><Heading className="size-3.5" /></button>
                      {mom.sections.length > 1 && (
                        <select aria-label="Move to section" value="" className="h-8 max-w-[9.5rem] rounded border border-control bg-surface px-1 text-[12.5px] text-muted"
                          onChange={(e) => { const to = Number(e.target.value); apply(movePoint(review.content, mom, i, j, to), `Moved a point to “${mom.sections[to].title}”.`) }}>
                          <option value="" disabled>Move to…</option>
                          {mom.sections.map((t, k) => (k === i ? null : <option key={k} value={k}>{t.title}</option>))}
                        </select>
                      )}
                      <button type="button" className={tool} title="Remove this point" aria-label="Remove this point" onClick={() => apply(removePoint(review.content, mom, i, j), 'Removed a point.')}><Trash2 className="size-3.5" /></button>
                    </span>
                  </span>
                ) : p}
              </li>)}</ul>
            {!print && !editing && <button type="button" className={action + ' ml-3'} onClick={() =>
              void copyText(sectionText({title:s.title,points})).then(() => setNotice(s.title + ' copied.'), () => setNotice('Could not copy. Select the text manually.'))}>Copy section</button>}
          </>}
        </section>
      })}
      {editing && (
        <form className="mt-5 flex flex-wrap items-center gap-2 border-t border-rule pt-4" onSubmit={(e) => { e.preventDefault(); if (adding.trim()) { apply(addSection(review.content, adding), `Added “${adding.trim()}”.`); setAdding('') } }}>
          <input aria-label="New section name" placeholder="New section name" value={adding} maxLength={90} onChange={(e) => setAdding(e.target.value)}
            className="h-10 min-w-0 flex-1 rounded-md border border-control bg-surface px-3 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25" />
          <button type="submit" disabled={!adding.trim()} className={action + ' inline-flex items-center gap-1 disabled:opacity-50'}><Plus aria-hidden="true" className="size-3.5" />Add Section</button>
        </form>
      )}
    </article>
  )
}
