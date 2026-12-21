import {
  AlertTriangle,
  Ban,
  CalendarPlus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  History,
  ImageIcon,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Undo2,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  addDaysIso,
  foodFor,
  isSundayIso,
  longDate,
  menuOptions,
  parsePesos,
  pesos,
  type FoodChoice,
  type Link,
  type ScheduleRow,
} from '../../shared/kids'
import { primaryButton, secondaryButton } from '../components/ActionButtons'
import { applyOp, KidsApiError, previewOp, sameLinks, type FieldConflict, type KidsData, type OpInput, type Preview } from './api'
import { ChangeList, Dialog, ReviewList } from './Dialog'
import { blockedNote, entryName, foodText, monthLabel, shortDate, statusOf, STATUS_FILTERS, stepMonth, weekdayDate, when, type Extras } from './model'
import { ResourceButton } from './Resources'

type Notify = (message: string, error?: boolean) => void

/* ── Preview, then apply exactly what was previewed ───────────────────────── */

function useChange(onApplied: (data: KidsData, summary: string) => void) {
  const [preview, setPreview] = useState<Preview | null>(null)
  const [error, setError] = useState<KidsApiError | null>(null)
  const [busy, setBusy] = useState<'preview' | 'apply' | null>(null)
  const seq = useRef(0)
  const applying = useRef(false)
  async function load(op: OpInput): Promise<{ preview?: Preview; error?: KidsApiError }> {
    const n = ++seq.current
    setBusy('preview')
    setError(null)
    try {
      const r = await previewOp(op)
      if (n === seq.current) setPreview(r.preview)
      return { preview: r.preview }
    } catch (e) {
      if (n === seq.current) {
        setPreview(null)
        setError(e as KidsApiError)
      }
      return { error: e as KidsApiError }
    } finally {
      if (n === seq.current) setBusy(null)
    }
  }
  async function apply(op: OpInput, p = preview) {
    if (applying.current || !p) return false
    applying.current = true
    setBusy('apply')
    setError(null)
    try {
      const result = await applyOp(op, p.hash, crypto.randomUUID())
      onApplied(result, result.summary)
      return true
    } catch (e) {
      const err = e as KidsApiError
      if (err.preview) setPreview(err.preview)
      setError(err)
      return false
    } finally {
      applying.current = false
      setBusy(null)
    }
  }
  const reset = () => {
    seq.current++
    setPreview(null)
    setError(null)
  }
  return { preview, error, busy, load, apply, reset }
}

function ErrorNote({ error }: { error: KidsApiError | null }) {
  if (!error || error.code === 'conflict') return null
  return (
    <p className="kids-banner is-error" role="alert">
      <AlertTriangle size={16} aria-hidden="true" /> {error.message}
    </p>
  )
}

/* ── Schedule ─────────────────────────────────────────────────────────────── */

export function Schedule({ data, extras, month, setMonth, onData, onRefresh, refreshing, notify, onPoster }: {
  data: KidsData
  extras: Extras
  month: string
  setMonth: (m: string) => void
  onData: (d: KidsData) => void
  onRefresh: () => void
  refreshing: boolean
  notify: Notify
  onPoster: (id: string) => void
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [editing, setEditing] = useState<ScheduleRow | null>(null)
  const [cancelling, setCancelling] = useState<{ row: ScheduleRow; label?: string } | null>(null)
  const [adding, setAdding] = useState(false)
  const { schedule, today } = data
  const rows = schedule.rows.filter((r) => r.kind === 'lesson' || r.kind === 'special')
  const completed = (r: ScheduleRow) => r.lesson !== null && !!extras.meta.get(r.lesson)?.completed
  const search = query.trim().toLowerCase()

  const visible = useMemo(() => {
    const test = STATUS_FILTERS.find((f) => f.key === filter)!.test
    const inMonth = (r: ScheduleRow) => {
      if (r.date) return r.date.startsWith(month)
      const span = schedule.spans.find((s) => s.id === r.id)
      return !!span && (!span.after || span.after.slice(0, 7) <= month) && (!span.before || span.before.slice(0, 7) >= month)
    }
    return rows
      .filter((r) => (search ? [entryName(r), r.title, r.label, r.teacher, r.assistants, r.dateText].join(' ').toLowerCase().includes(search) : inMonth(r)))
      .filter((r) => (search ? r.date || r.kind === 'special' || r.status === 'unscheduled' : true))
      .filter((r) => test(statusOf(r, today, completed(r)).key, r))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, month, search, filter, today, extras.meta, schedule.spans])

  const unscheduled = rows.filter((r) => r.kind === 'lesson' && !r.date)
  const lastDated = rows.filter((r) => r.kind === 'lesson' && r.date).at(-1)
  const pending = unscheduled.filter((r) => lastDated && r.row < lastDated.row)
  const interrupted = extras.history.filter((h) => h.status === 'interrupted')
  const onApplied = (d: KidsData, summary: string) => {
    onData(d)
    notify(`${summary}. Synced with Google Sheets.`)
    void extras.reload()
  }

  return (
    <section aria-labelledby="kids-schedule-heading" className="kids-section">
      <div className="kids-toolbar">
        <div className="kids-month" role="group" aria-label="Month">
          <button type="button" className="kids-icon-btn" aria-label="Previous month" onClick={() => setMonth(stepMonth(month, -1))}>
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <label className="kids-month-input">
            <span id="kids-schedule-heading">{monthLabel(month)}</span>
            <input type="month" value={month} aria-label="Choose month" onChange={(e) => /^\d{4}-\d{2}$/.test(e.target.value) && setMonth(e.target.value)} />
          </label>
          <button type="button" className="kids-icon-btn" aria-label="Next month" onClick={() => setMonth(stepMonth(month, 1))}>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
          <button type="button" className="kids-chip-btn" onClick={() => setMonth(today.slice(0, 7))} disabled={month === today.slice(0, 7)}>
            Today
          </button>
        </div>
        <div className="kids-toolbar-end">
          <button type="button" className={secondaryButton} onClick={onRefresh} disabled={refreshing} aria-label="Refresh from Google Sheets">
            <RefreshCw size={16} aria-hidden="true" className={refreshing ? 'kids-spin' : ''} />
            <span className="kids-hide-sm">Refresh</span>
          </button>
          <a className={secondaryButton} href={`${data.spreadsheetUrl}#gid=${data.sheets['New City Catechism Curriculum'] ?? 0}`} target="_blank" rel="noopener noreferrer" aria-label="Open the Google Spreadsheet">
            <ExternalLink size={16} aria-hidden="true" />
            <span className="kids-hide-sm">Open Sheet</span>
          </a>
          <button type="button" className={primaryButton} onClick={() => setAdding(true)} disabled={!data.writable}>
            <Plus size={16} aria-hidden="true" /> Add Class
          </button>
        </div>
      </div>

      <div className="kids-filters">
        <label className="kids-search">
          <Search size={16} aria-hidden="true" />
          <input type="search" placeholder="Search lessons, titles, teachers" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search the schedule" />
        </label>
        <select className="kids-select" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter by status">
          {STATUS_FILTERS.map((f) => (
            <option key={f.key} value={f.key}>{f.label}</option>
          ))}
        </select>
      </div>

      {schedule.conflicts.map((c) => (
        <p key={c.date} className="kids-banner is-warn" role="note">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>
            <strong>{longDate(c.date)}</strong> has {c.ids.length} entries ({c.ids.map((id) => entryName(rows.find((r) => r.id === id)!)).join(' and ')}). Rescheduling through this date waits until one is moved.
          </span>
        </p>
      ))}
      {interrupted.map((h) => (
        <p key={h.id} className="kids-banner is-error" role="alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>“{h.summary}” did not confirm ({when(h.created_at)}). The sheet is shown as it is now; check it before repeating the change.</span>
        </p>
      ))}

      {search && <p className="kids-muted">{visible.length} match{visible.length === 1 ? '' : 'es'} across all months.</p>}
      {!visible.length ? (
        <div className="kids-empty">
          <CalendarPlus size={22} aria-hidden="true" />
          <div>
            <strong>{search ? 'No matching classes' : `No Sunday School entries in ${monthLabel(month)}`}</strong>
            <span>{search ? 'Try another name, lesson number or title.' : 'Use Add Class to schedule a lesson or a special activity.'}</span>
          </div>
        </div>
      ) : (
        <div className="kids-table" role="table" aria-label={`Sunday School, ${monthLabel(month)}`}>
          <div className="kids-thead" role="row">
            {['Date', 'Lesson', 'Teacher', 'Assistant/s', 'Food', 'Status', ''].map((h, i) => (
              <span role="columnheader" key={i}>{h}</span>
            ))}
          </div>
          {visible.map((r) => (
            <ClassRow
              key={r.id}
              row={r}
              data={data}
              extras={extras}
              completed={completed(r)}
              onEdit={() => setEditing(r)}
              onCancel={() => setCancelling({ row: r })}
              onPoster={() => onPoster(r.id)}
            />
          ))}
        </div>
      )}

      {unscheduled.length > 0 && (
        <details className="kids-disclosure" open={pending.length > 0}>
          <summary>
            <ChevronDown size={16} aria-hidden="true" />
            Unscheduled lessons <span className="kids-count">{unscheduled.length}</span>
            {pending.length > 0 && <span className="kids-pill is-warn">{pending.length} waiting to be rescheduled</span>}
          </summary>
          <ul className="kids-unscheduled">
            {unscheduled.slice(0, pending.length + 6).map((r) => (
              <li key={r.id}>
                <span>
                  <strong>Lesson {r.lesson}</strong> {r.title || <em className="kids-muted">No title yet</em>}
                </span>
                {pending.includes(r) && <span className="kids-pill is-warn">Pending</span>}
                <button type="button" className="kids-action" disabled={!data.writable} onClick={() => setEditing(r)}>
                  <CalendarPlus size={16} aria-hidden="true" /> <span className="kids-action-label">Schedule</span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <HistoryPanel data={data} extras={extras} onApplied={onApplied} />

      {editing && <ClassEditor
        key={editing.id}
        row={editing}
        data={data}
        extras={extras}
        onClose={() => setEditing(null)}
        onApplied={onApplied}
        notify={notify}
      />}
      {cancelling && <CancelDialog
        key={cancelling.row.id + (cancelling.label ?? '')}
        target={cancelling}
        data={data}
        onClose={() => setCancelling(null)}
        onApplied={(d, s) => {
          setCancelling(null)
          onApplied(d, s)
        }}
      />}
      {adding && <AddDialog
        data={data}
        onClose={() => setAdding(false)}
        onSchedule={(r) => {
          setAdding(false)
          setEditing(r)
        }}
        onCancelInstead={(row, label) => {
          setAdding(false)
          setCancelling({ row, label })
        }}
        onApplied={(d, s) => {
          setAdding(false)
          onApplied(d, s)
        }}
      />}
    </section>
  )
}

function ClassRow({ row: r, data, extras, completed, onEdit, onCancel, onPoster }: {
  row: ScheduleRow
  data: KidsData
  extras: Extras
  completed: boolean
  onEdit: () => void
  onCancel: () => void
  onPoster: () => void
}) {
  const status = statusOf(r, data.today, completed)
  const isLesson = r.kind === 'lesson'
  const food = r.date && isLesson ? foodFor(r.date, data.menu, extras.food.get(r.date)) : null
  const canCancel = data.writable && isLesson && !!r.date && r.date >= data.today && !completed
  const needsTeacher = status.key === 'upcoming' && !r.teacher
  return (
    <div className={'kids-row is-' + status.key + (isLesson ? '' : ' is-entry')} role="row">
      <span role="cell" className="kids-cell-date">
        {r.date ? (
          <>
            <strong>{shortDate(r.date)}</strong>
            <small>{weekdayDate(r.date).split(',')[0]}</small>
          </>
        ) : (
          <strong className="kids-muted">{r.dateText || 'No date'}</strong>
        )}
      </span>
      <span role="cell" className="kids-cell-lesson">
        <strong>{isLesson ? `Lesson ${r.lesson}` : r.label || r.title || 'Sunday entry'}</strong>
        {isLesson && r.title && <span className="kids-title" title={r.title}>{r.title}</span>}
      </span>
      <span role="cell" className="kids-cell-person" data-label="Teacher">
        {isLesson ? r.teacher || <em className={needsTeacher ? 'kids-needs' : 'kids-muted'}>{needsTeacher ? 'Needs teacher' : '—'}</em> : <span className="kids-muted">—</span>}
      </span>
      <span role="cell" className="kids-cell-person" data-label="Assistant/s">
        {isLesson ? r.assistants || <span className="kids-muted">—</span> : <span className="kids-muted">—</span>}
      </span>
      <span role="cell" className="kids-cell-food" data-label="Food">
        {food ? <span className={food.source === 'needed' ? 'kids-needs' : ''}>{foodText(food)}</span> : <span className="kids-muted">—</span>}
      </span>
      <span role="cell" className="kids-cell-status">
        <span className={'kids-status is-' + status.key}>{status.label}</span>
      </span>
      <span role="cell" className="kids-cell-actions">
        <ResourceButton row={r} />
        <button type="button" className="kids-action" onClick={onEdit} disabled={!data.writable && !isLesson}>
          <Pencil size={16} aria-hidden="true" />
          <span className="kids-action-label">Edit</span>
        </button>
        {isLesson && (
          <button type="button" className="kids-action" onClick={onCancel} disabled={!canCancel} title={canCancel ? undefined : 'Only upcoming classes can be cancelled'}>
            <Ban size={16} aria-hidden="true" />
            <span className="kids-action-label">Cancel</span>
          </button>
        )}
        {r.date && (
          <button type="button" className="kids-action" onClick={onPoster}>
            <ImageIcon size={16} aria-hidden="true" />
            <span className="kids-action-label">Poster</span>
          </button>
        )}
      </span>
    </div>
  )
}

/* ── Class editor ─────────────────────────────────────────────────────────── */

type FoodSelect = string // 'suggested' | 'menu:n' | 'custom' | 'none'

function LinksEditor({ label, links, onChange }: { label: string; links: Link[]; onChange: (l: Link[]) => void }) {
  return (
    <fieldset className="kids-links-editor">
      <legend>{label}</legend>
      {links.map((l, i) => (
        <div key={i} className="kids-link-row">
          <input aria-label={`${label} ${i + 1} label`} placeholder="Label" value={l.label} onChange={(e) => onChange(links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
          <input aria-label={`${label} ${i + 1} address`} placeholder="https://" inputMode="url" value={l.url} onChange={(e) => onChange(links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
          <button type="button" className="kids-icon-btn" aria-label={`Remove ${label} ${i + 1}`} onClick={() => onChange(links.filter((_, j) => j !== i))}>
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </div>
      ))}
      {links.length < 6 && (
        <button type="button" className="kids-chip-btn" onClick={() => onChange([...links, { label: '', url: '', kind: 'link' }])}>
          <Plus size={14} aria-hidden="true" /> Add link
        </button>
      )}
    </fieldset>
  )
}

function ClassEditor({ row, data, extras, onClose, onApplied, notify }: {
  row: ScheduleRow
  data: KidsData
  extras: Extras
  onClose: () => void
  onApplied: (d: KidsData, summary: string) => void
  notify: Notify
}) {
  const [form, setForm] = useState(() => initial(row))
  const [assign, setAssign] = useState<'date' | 'lesson'>('date')
  const [step, setStep] = useState<'edit' | 'review'>('edit')
  const [conflict, setConflict] = useState<FieldConflict[] | null>(null)
  const [expectOverride, setExpectOverride] = useState<Record<string, unknown>>({})
  const [saving, setSaving] = useState(false)
  const [localError, setLocalError] = useState('')
  const change = useChange(onApplied)
  function initial(r: ScheduleRow) {
    const choice = r.date ? extras.food.get(r.date) : undefined
    return {
      date: r.date ?? '',
      title: r.title,
      label: r.label || r.title,
      teacher: r.teacher,
      assistants: r.assistants,
      plan: r.plan,
      guide: r.guide,
      food: (choice ? (choice.kind === 'menu' ? 'menu:' + choice.sunday : choice.kind) : 'suggested') as FoodSelect,
      customFood: choice?.kind === 'custom' ? choice.food : '',
      customDrinks: choice?.kind === 'custom' ? choice.drinks : '',
      customCost: choice?.kind === 'custom' ? (choice.centavos / 100).toFixed(2) : '',
      completed: r.lesson !== null && !!extras.meta.get(r.lesson)?.completed,
      notes: (r.lesson !== null && extras.meta.get(r.lesson)?.notes) || '',
    }
  }
  const r = row
  const f = form
  const isLesson = r.kind === 'lesson'
  const set = (patch: Partial<typeof f>) => setForm({ ...f, ...patch })
  const dateChanged = (f.date || null) !== r.date
  const options = menuOptions(data.menu)
  const suggested = f.date ? foodFor(f.date, data.menu) : null

  function sheetOp(): OpInput | null {
    const setFields: Record<string, unknown> = {}
    const expect: Record<string, unknown> = {}
    const put = (key: string, now: unknown, was: unknown) => {
      setFields[key] = now
      expect[key] = key in expectOverride ? expectOverride[key] : was
    }
    if (dateChanged) put('date', f.date || null, r.date)
    if (isLesson) {
      if (f.title.trim() !== r.title) put('title', f.title, r.title)
      if (f.teacher.trim() !== r.teacher) put('teacher', f.teacher.trim(), r.teacher)
      if (f.assistants.trim() !== r.assistants) put('assistants', f.assistants.trim(), r.assistants)
      if (!sameLinks(f.plan, r.plan)) put('plan', f.plan, r.plan)
      if (!sameLinks(f.guide, r.guide)) put('guide', f.guide, r.guide)
    } else if (f.label.trim() !== (r.label || r.title) && r.label) {
      put('label', f.label.trim(), r.label)
    }
    return Object.keys(setFields).length ? { kind: 'edit', id: r.id, expect, set: setFields, assign } : null
  }
  function foodChoice(): FoodChoice | null | 'invalid' {
    if (f.food === 'suggested') return null
    if (f.food === 'none') return { kind: 'none' }
    if (f.food === 'custom') {
      const cents = parsePesos(f.customCost || '0') ?? (f.customCost.trim() === '' ? 0 : null)
      if (!f.customFood.trim() || cents === null) return 'invalid'
      return { kind: 'custom', food: f.customFood.trim(), drinks: f.customDrinks.trim(), centavos: cents }
    }
    return { kind: 'menu', sunday: Number(f.food.split(':')[1]) }
  }

  async function save(confirmed = false) {
    setLocalError('')
    for (const l of [...f.plan, ...f.guide]) if (!/^https?:\/\/\S+$/i.test(l.url.trim())) return setLocalError('Each link needs an address starting with https://.')
    if (f.date && !isSundayIso(f.date)) return setLocalError('Choose a Sunday.')
    const food = foodChoice()
    if (food === 'invalid') return setLocalError('Enter the custom food and a valid estimated cost (for example 250 or 250.00).')
    const op = sheetOp()
    setSaving(true)
    try {
      if (op) {
        const loaded = confirmed && change.preview ? { preview: change.preview } : await change.load(op)
        const p = loaded.preview
        if (!p) {
          if (loaded.error?.code === 'conflict' && loaded.error.fields) setConflict(loaded.error.fields)
          return
        }
        const ripple = p.changes.filter((c) => c.id !== r.id).length > 0 || dateChanged
        if ((ripple || p.review.length) && !confirmed) {
          setStep('review')
          return
        }
        const ok = await change.apply(op, p)
        if (!ok) return
      }
      // App-only details: food for the (new) date, notes and completion for the lesson.
      const date = f.date || null
      const extrasErrors: string[] = []
      if (date && isLesson) {
        const current = extras.food.get(date) ?? null
        if (JSON.stringify(current) !== JSON.stringify(food)) await extras.saveFood(date, food).catch((e: Error) => extrasErrors.push(e.message))
      }
      if (r.lesson !== null) {
        const m = extras.meta.get(r.lesson)
        if ((m?.completed ?? false) !== f.completed || (m?.notes ?? '') !== f.notes.trim()) {
          await extras.saveMeta(r.lesson, { completed: f.completed, notes: f.notes }).catch((e: Error) => extrasErrors.push(e.message))
        }
      }
      if (extrasErrors.length) {
        setLocalError((op ? 'The sheet was updated, but ' : '') + extrasErrors.join(' ') + ' Try Save again.')
        return
      }
      if (!op) notify('Class details saved.')
      onClose()
    } finally {
      setSaving(false)
    }
  }
  const busy = saving || change.busy !== null
  const title = isLesson ? (r.date ? `Edit Lesson ${r.lesson}` : `Schedule Lesson ${r.lesson}`) : 'Edit entry'
  return (
    <Dialog
      open
      wide={step === 'review'}
      title={step === 'review' ? 'Review schedule changes' : title}
      subtitle={step === 'review' ? `${change.preview?.changes.length ?? 0} entries change in Google Sheets.` : r.date ? weekdayDate(r.date) : 'Not yet scheduled'}
      onClose={onClose}
      busy={busy}
      footer={
        step === 'review' ? (
          <>
            <button type="button" className={secondaryButton} onClick={() => setStep('edit')} disabled={busy}>Back</button>
            <button type="button" className={primaryButton} disabled={busy || !change.preview || change.preview.review.length > 0} onClick={() => void save(true)}>
              {busy ? 'Saving…' : 'Save Changes'}
            </button>
          </>
        ) : (
          <>
            <button type="button" className={secondaryButton} onClick={onClose} disabled={busy}>Cancel</button>
            <button type="button" className={primaryButton} disabled={busy || (!data.writable && !!sheetOp())} onClick={() => void save()}>
              {busy ? (change.busy === 'apply' ? 'Synchronizing with Google Sheets…' : 'Checking…') : dateChanged ? 'Preview Changes' : 'Save'}
            </button>
          </>
        )
      }
    >
      {conflict && (
        <div className="kids-banner is-warn" role="alert">
          <strong>Someone changed this class in Google Sheets.</strong>
          <dl className="kids-conflict">
            {conflict.map((c) => (
              <div key={c.field}>
                <dt>{c.field}</dt>
                <dd>Sheet now: <b>{show(c.sheet)}</b></dd>
                <dd>You started from: {show(c.yours)}</dd>
              </div>
            ))}
          </dl>
          <div className="kids-inline-actions">
            <button type="button" className={secondaryButton} onClick={() => {
              const next = { ...f }
              for (const c of conflict) {
                if (c.field === 'date') next.date = (c.sheet as string) ?? ''
                else if (c.field in next) (next as Record<string, unknown>)[c.field] = c.sheet
              }
              setForm(next)
              setConflict(null)
              setExpectOverride({})
            }}>Use sheet values</button>
            <button type="button" className={primaryButton} onClick={() => {
              setExpectOverride(Object.fromEntries(conflict.map((c) => [c.field, c.sheet])))
              setConflict(null)
            }}>Keep my changes</button>
          </div>
        </div>
      )}
      {localError && <p className="kids-banner is-error" role="alert"><AlertTriangle size={16} aria-hidden="true" /> {localError}</p>}
      <ErrorNote error={change.error} />
      {!data.writable && <p className="kids-banner">{data.readOnly}</p>}

      {step === 'review' && change.preview ? (
        <>
          <ReviewList review={change.preview.review} />
          <ChangeList changes={change.preview.changes} created={change.preview.created} />
          {blockedNote(change.preview.blocked) && <p className="kids-muted">{blockedNote(change.preview.blocked)}</p>}
        </>
      ) : (
        <div className="kids-form">
          <div className="kids-field-row">
            <label className="kids-field">
              <span>Class date</span>
              <input type="date" step={7} value={f.date} onChange={(e) => set({ date: e.target.value })} />
              {f.date && !isSundayIso(f.date) && <small className="kids-needs">Choose a Sunday.</small>}
            </label>
            {isLesson && (
              <label className="kids-field">
                <span>Lesson number</span>
                <input value={String(r.lesson)} readOnly aria-readonly="true" />
                <small>Fixed by the curriculum.</small>
              </label>
            )}
          </div>
          {isLesson ? (
            <>
              <label className="kids-field">
                <span>Lesson title</span>
                <textarea rows={2} value={f.title} onChange={(e) => set({ title: e.target.value })} />
              </label>
              <div className="kids-field-row">
                <label className="kids-field">
                  <span>Teacher</span>
                  <input value={f.teacher} autoComplete="off" onChange={(e) => set({ teacher: e.target.value })} placeholder="Type a name" />
                </label>
                <label className="kids-field">
                  <span>Assistant/s</span>
                  <input value={f.assistants} autoComplete="off" onChange={(e) => set({ assistants: e.target.value })} placeholder="Names, separated by commas" />
                </label>
              </div>
              {dateChanged && r.date && (
                <fieldset className="kids-radio">
                  <legend>Teachers and assistants of lessons that move</legend>
                  <label><input type="radio" checked={assign === 'date'} onChange={() => setAssign('date')} /> Keep them with their original Sundays</label>
                  <label><input type="radio" checked={assign === 'lesson'} onChange={() => setAssign('lesson')} /> Move them with their lessons</label>
                </fieldset>
              )}
              <LinksEditor label="Lesson plan" links={f.plan} onChange={(plan) => set({ plan })} />
              <LinksEditor label="Teacher's guide and resources" links={f.guide} onChange={(guide) => set({ guide })} />
              <p className="kids-muted kids-small">Links you leave unchanged keep their Google Sheets smart chips. A changed field is saved as labelled links.</p>
              <div className="kids-field-row">
                <label className="kids-field">
                  <span>Food and drinks</span>
                  <select value={f.food} onChange={(e) => set({ food: e.target.value })} disabled={!f.date}>
                    <option value="suggested">
                      {suggested?.food ? `Suggested: ${foodText(suggested)} (${pesos(suggested.centavos)})` : f.date ? 'No menu for this Sunday: choose one' : 'Set a date first'}
                    </option>
                    {options.map((o) => (
                      <option key={o.key} value={o.key}>{foodText({ food: o.food, drinks: o.drinks, centavos: o.centavos, source: 'override' })} ({pesos(o.centavos)})</option>
                    ))}
                    <option value="custom">Custom…</option>
                    <option value="none">None</option>
                  </select>
                  <small>Food belongs to the Sunday, not the lesson.</small>
                </label>
                {isLesson && (
                  <label className="kids-field kids-check">
                    <input type="checkbox" checked={f.completed} disabled={!r.date || r.date > data.today} onChange={(e) => set({ completed: e.target.checked })} />
                    <span>Class was conducted (completed)</span>
                  </label>
                )}
              </div>
              {f.food === 'custom' && (
                <div className="kids-field-row is-three">
                  <label className="kids-field"><span>Food</span><input value={f.customFood} onChange={(e) => set({ customFood: e.target.value })} /></label>
                  <label className="kids-field"><span>Drinks</span><input value={f.customDrinks} onChange={(e) => set({ customDrinks: e.target.value })} /></label>
                  <label className="kids-field"><span>Estimated cost (₱)</span><input inputMode="decimal" value={f.customCost} onChange={(e) => set({ customCost: e.target.value })} placeholder="0.00" /></label>
                </div>
              )}
              <label className="kids-field">
                <span>Notes (app only)</span>
                <textarea rows={2} value={f.notes} onChange={(e) => set({ notes: e.target.value })} />
              </label>
            </>
          ) : (
            <label className="kids-field">
              <span>Entry</span>
              <input value={f.label} onChange={(e) => set({ label: e.target.value })} disabled={!r.label} />
              {!r.label && <small>This entry is written in the Title column; edit it in Google Sheets.</small>}
            </label>
          )}
        </div>
      )}
    </Dialog>
  )
}

const show = (v: unknown) => (Array.isArray(v) ? v.map((l) => (l as Link).label).join(', ') || 'none' : v === null || v === '' ? 'empty' : String(v))

/* ── Cancel a class ───────────────────────────────────────────────────────── */

const REASONS = ['Conference', 'No kids present', 'Early start of service', 'Holiday', 'Church event']

function CancelDialog({ target, data, onClose, onApplied }: {
  target: { row: ScheduleRow; label?: string }
  data: KidsData
  onClose: () => void
  onApplied: (d: KidsData, summary: string) => void
}) {
  const [reason, setReason] = useState(target.label ? 'other' : 'Conference')
  const [other, setOther] = useState(target.label ?? '')
  const [reschedule, setReschedule] = useState(true)
  const [assign, setAssign] = useState<'date' | 'lesson'>('date')
  const change = useChange(onApplied)
  const row = target.row
  const text = reason === 'other' ? other.trim() : reason
  const op: OpInput = { kind: 'cancel', id: row.id, reason: text, label: target.label, reschedule, assign }
  const key = JSON.stringify(op)
  useEffect(() => {
    const t = window.setTimeout(() => void change.load(op), 250)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  const p = change.preview
  const affected = p ? p.changes.filter((c) => c.kind === 'moved' || c.kind === 'new-date' || c.kind === 'unscheduled').length : 0
  const busy = change.busy !== null
  return (
    <Dialog
      open
      wide
      title={target?.label ? `Replace Lesson ${row.lesson} with “${target.label}”` : 'Cancel Class'}
      subtitle={`${weekdayDate(row.date!)} · Lesson ${row.lesson}: ${row.title}`}
      onClose={onClose}
      busy={change.busy === 'apply'}
      footer={
        <>
          <button type="button" className={secondaryButton} onClick={onClose} disabled={change.busy === 'apply'}>Keep Class</button>
          <button type="button" className={primaryButton} disabled={busy || !p || p.review.length > 0 || !data.writable || (reason === 'other' && !text)} onClick={() => void change.apply(op)}>
            {change.busy === 'apply' ? 'Synchronizing with Google Sheets…' : reschedule ? 'Cancel and Reschedule Lessons' : 'Cancel Without Rescheduling'}
          </button>
        </>
      }
    >
      {!data.writable && <p className="kids-banner">{data.readOnly}</p>}
      <div className="kids-form">
        {!target?.label && (
          <div className="kids-field-row">
            <label className="kids-field">
              <span>Reason</span>
              <select value={reason} onChange={(e) => setReason(e.target.value)}>
                {REASONS.map((x) => <option key={x}>{x}</option>)}
                <option value="other">Other…</option>
              </select>
            </label>
            {reason === 'other' && (
              <label className="kids-field">
                <span>Describe the reason</span>
                <input value={other} maxLength={120} onChange={(e) => setOther(e.target.value)} />
              </label>
            )}
          </div>
        )}
        <p className="kids-muted kids-small">The sheet will show “{target?.label || (text ? `NO CLASS (${text})` : 'NO CLASS')}” on {longDate(row.date!)}.</p>
        <label className="kids-switch">
          <input type="checkbox" role="switch" checked={reschedule} onChange={(e) => setReschedule(e.target.checked)} />
          <span>
            <strong>Reschedule succeeding lessons</strong>
            <small>Lesson {row.lesson} moves to the next available Sunday and later lessons follow, skipping Sundays that already have an entry.</small>
          </span>
        </label>
        <fieldset className="kids-radio">
          <legend>Teachers and assistants</legend>
          <label><input type="radio" checked={assign === 'date'} onChange={() => setAssign('date')} /> <span>Keep them with their original Sundays <small>(recommended)</small></span></label>
          <label><input type="radio" checked={assign === 'lesson'} onChange={() => setAssign('lesson')} /> Move them with their lessons</label>
        </fieldset>
      </div>
      <ErrorNote error={change.error} />
      <div className="kids-preview" aria-live="polite" aria-busy={change.busy === 'preview'}>
        <div className="kids-preview-head">
          <h3>Revised schedule</h3>
          <span className="kids-muted">{change.busy === 'preview' ? 'Updating preview…' : p ? `${affected} lesson${affected === 1 ? '' : 's'} affected` : ''}</span>
        </div>
        {p && (
          <>
            <ReviewList review={p.review} />
            <ChangeList changes={p.changes} created={p.created} />
            {blockedNote(p.blocked) && <p className="kids-muted kids-small">{blockedNote(p.blocked)}</p>}
            {!reschedule && <p className="kids-muted kids-small">Lesson {row.lesson} stays in the curriculum without a date, marked as waiting to be rescheduled.</p>}
            <p className="kids-muted kids-small">Nothing changes until you confirm. The original Sunday’s teacher and assistant are kept in the change history.</p>
          </>
        )}
      </div>
    </Dialog>
  )
}

/* ── Add a class or a special activity ────────────────────────────────────── */

function AddDialog({ data, onClose, onSchedule, onCancelInstead, onApplied }: {
  data: KidsData
  onClose: () => void
  onSchedule: (r: ScheduleRow) => void
  onCancelInstead: (r: ScheduleRow, label: string) => void
  onApplied: (d: KidsData, summary: string) => void
}) {
  const rows = data.schedule.rows
  const unscheduled = rows.filter((r) => r.kind === 'lesson' && !r.date)
  const [mode, setMode] = useState<'lesson' | 'special'>('lesson')
  const [date, setDate] = useState(() => addDaysIso(rows.filter((r) => r.date).map((r) => r.date!).sort().at(-1) ?? data.today, 7))
  const [label, setLabel] = useState('')
  const [lesson, setLesson] = useState(unscheduled[0]?.id ?? '')
  const change = useChange(onApplied)
  const onLesson = rows.find((r) => r.kind === 'lesson' && r.date === date)
  const op: OpInput = { kind: 'add', date, label }
  async function submit() {
    if (mode === 'lesson') {
      const r = rows.find((x) => x.id === lesson)
      if (r) onSchedule(r)
      return
    }
    if (onLesson) return onCancelInstead(onLesson, label.trim())
    const p = change.preview ?? (await change.load(op)).preview
    if (p && !p.review.length) await change.apply(op, p)
  }
  return (
    <Dialog
      open
      title="Add Class"
      subtitle="Schedule a curriculum lesson, or add a special activity or break on a Sunday."
      onClose={onClose}
      busy={change.busy === 'apply'}
      footer={
        <>
          <button type="button" className={secondaryButton} onClick={onClose}>Cancel</button>
          <button type="button" className={primaryButton} disabled={change.busy !== null || (mode === 'special' && (!label.trim() || !isSundayIso(date))) || (mode === 'lesson' && !lesson)} onClick={() => void submit()}>
            {mode === 'lesson' ? 'Continue' : onLesson ? 'Continue to Cancel Class' : change.busy === 'apply' ? 'Synchronizing…' : 'Add to Schedule'}
          </button>
        </>
      }
    >
      <div className="kids-segment" role="radiogroup" aria-label="What to add">
        <button type="button" role="radio" aria-checked={mode === 'lesson'} onClick={() => setMode('lesson')}>Curriculum lesson</button>
        <button type="button" role="radio" aria-checked={mode === 'special'} onClick={() => { setMode('special'); change.reset() }}>Special activity or break</button>
      </div>
      <div className="kids-form">
        {mode === 'lesson' ? (
          unscheduled.length ? (
            <label className="kids-field">
              <span>Unscheduled lesson</span>
              <select value={lesson} onChange={(e) => setLesson(e.target.value)}>
                {unscheduled.map((r) => (
                  <option key={r.id} value={r.id}>Lesson {r.lesson}{r.title ? ` — ${r.title.slice(0, 70)}` : ''}</option>
                ))}
              </select>
              <small>The next step sets its date and shows which lessons move.</small>
            </label>
          ) : (
            <p className="kids-muted">Every curriculum lesson already has a date.</p>
          )
        ) : (
          <>
            <div className="kids-field-row">
              <label className="kids-field">
                <span>Sunday</span>
                <input type="date" step={7} value={date} onChange={(e) => { setDate(e.target.value); change.reset() }} />
              </label>
              <label className="kids-field">
                <span>Activity</span>
                <input value={label} maxLength={200} list="kids-activity-names" placeholder="e.g. Orientation" onChange={(e) => { setLabel(e.target.value); change.reset() }} />
                <datalist id="kids-activity-names">
                  {['Orientation', 'Break / Team Meeting', "Kids' performance rehearsal", 'CAROL SUNDAY', 'NO CLASS (Holiday)'].map((x) => <option key={x} value={x} />)}
                </datalist>
              </label>
            </div>
            {date && !isSundayIso(date) && <p className="kids-needs kids-small">Choose a Sunday.</p>}
            {onLesson && <p className="kids-banner is-warn">Lesson {onLesson.lesson} is scheduled on this Sunday. Continue to cancel it for “{label || 'this activity'}”; the lessons can be rescheduled.</p>}
            <ErrorNote error={change.error} />
            {change.preview && <ChangeList changes={change.preview.changes} created={[]} />}
          </>
        )}
      </div>
    </Dialog>
  )
}

/* ── History and undo ─────────────────────────────────────────────────────── */

function HistoryPanel({ data, extras, onApplied }: { data: KidsData; extras: Extras; onApplied: (d: KidsData, s: string) => void }) {
  const [undoing, setUndoing] = useState<string | null>(null)
  const change = useChange((d, s) => {
    setUndoing(null)
    onApplied(d, s)
  })
  const items = extras.history.filter((h) => h.kind !== 'tracker' || h.status !== 'applied').slice(0, 15)
  if (extras.state === 'missing') return <p className="kids-banner">Change history appears once the Kids Ministry database tables are added.</p>
  if (!items.length) return null
  const op = (id: string): OpInput => ({ kind: 'restore', historyId: id })
  return (
    <details className="kids-disclosure">
      <summary>
        <History size={16} aria-hidden="true" /> Change history
      </summary>
      <ul className="kids-history">
        {items.map((h) => (
          <li key={h.id}>
            <div>
              <strong>{h.summary}</strong>
              <small>
                {when(h.created_at)} · {h.status === 'applied' ? 'Synced' : h.status === 'undone' ? 'Undone' : h.status === 'interrupted' ? 'Not confirmed' : h.status === 'failed' ? 'Failed, nothing changed' : 'Saving'}
                {h.assign_mode ? ` · people ${h.assign_mode === 'date' ? 'kept with dates' : 'moved with lessons'}` : ''}
              </small>
            </div>
            {h.kind === 'cancel' && h.status === 'applied' && data.writable && (
              <button type="button" className="kids-action" onClick={() => { setUndoing(h.id); void change.load(op(h.id)) }}>
                <Undo2 size={16} aria-hidden="true" /> <span className="kids-action-label">Undo</span>
              </button>
            )}
          </li>
        ))}
      </ul>
      <Dialog
        open={!!undoing}
        wide
        title="Undo Rescheduling"
        subtitle="Restores the cancelled lesson and every lesson that moved to their earlier Sundays and teachers."
        onClose={() => setUndoing(null)}
        busy={change.busy === 'apply'}
        footer={
          <>
            <button type="button" className={secondaryButton} onClick={() => setUndoing(null)}>Keep Current Schedule</button>
            <button type="button" className={primaryButton} disabled={!change.preview || change.busy !== null || change.preview.review.length > 0} onClick={() => undoing && void change.apply(op(undoing))}>
              {change.busy === 'apply' ? 'Synchronizing…' : 'Restore Original Schedule'}
            </button>
          </>
        }
      >
        <ErrorNote error={change.error} />
        {change.busy === 'preview' && <p className="kids-muted">Checking the sheet…</p>}
        {change.preview && (
          <>
            <ReviewList review={change.preview.review} />
            <ChangeList changes={change.preview.changes} created={[]} />
          </>
        )}
      </Dialog>
    </details>
  )
}
