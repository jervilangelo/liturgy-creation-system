import { AlertTriangle, Check, ExternalLink } from 'lucide-react'
import { useMemo, useState } from 'react'
import { KIDS_SHEETS, type Tracker, type TrackerTask } from '../../shared/kids'
import { primaryButton, secondaryButton } from '../components/ActionButtons'
import { KidsApiError, saveTask, type KidsData } from './api'
import { lessonLinks } from './model'
import { LinkItem } from './Resources'

type Notify = (message: string, error?: boolean) => void

const WORKSHEETS: { title: string; note: string }[] = [
  { title: KIDS_SHEETS.curriculum, note: 'Sunday School schedule and curriculum' },
  { title: KIDS_SHEETS.tracker, note: 'Lesson preparation tasks' },
  { title: KIDS_SHEETS.volunteers, note: 'Volunteer list' },
  { title: KIDS_SHEETS.fund, note: 'Food menu and estimated budget' },
  { title: KIDS_SHEETS.minutes, note: 'Ministry meeting minutes' },
  { title: KIDS_SHEETS.pasay, note: 'Separate outreach schedule' },
]

export function ResourcesTab({ data, onTracker, notify }: { data: KidsData; onTracker: (t: Tracker) => void; notify: Notify }) {
  const lessons = data.schedule.rows.filter((r) => r.kind === 'lesson')
  const next = lessons.find((r) => r.date && r.date >= data.today) ?? lessons.find((r) => !r.date) ?? lessons[0]
  const [selected, setSelected] = useState(next?.lesson ?? 1)
  const row = lessons.find((r) => r.lesson === selected)
  const links = row ? lessonLinks(row) : []

  return (
    <div className="kids-resources">
      <section className="kids-card" aria-labelledby="kids-lesson-resources">
        <div className="kids-card-head">
          <h3 id="kids-lesson-resources">Lesson resources</h3>
          <select className="kids-select" value={selected} onChange={(e) => setSelected(Number(e.target.value))} aria-label="Lesson">
            {lessons.map((r) => (
              <option key={r.id} value={r.lesson!}>Lesson {r.lesson}{r.date ? ` · ${r.date}` : ''}</option>
            ))}
          </select>
        </div>
        {row && (
          <>
            <p className="kids-lesson-title">{row.title || <span className="kids-muted">No title in the sheet yet.</span>}</p>
            {links.length ? (
              <div className="kids-link-list">{links.map(({ link, prefix }) => <LinkItem key={link.url} link={link} prefix={prefix} />)}</div>
            ) : (
              <p className="kids-muted">No lesson plan or teacher’s guide links in the sheet for this lesson.</p>
            )}
            {row.planText && !row.plan.length && <p className="kids-muted kids-small">Lesson plan cell: “{row.planText}” (no link)</p>}
          </>
        )}
        <details className="kids-disclosure is-flat">
          <summary>All lessons with resources</summary>
          <ul className="kids-resource-index">
            {lessons.filter((r) => lessonLinks(r).length).map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => setSelected(r.lesson!)} aria-current={r.lesson === selected || undefined}>
                  <strong>Lesson {r.lesson}</strong>
                  <span>{lessonLinks(r).map((l) => l.link.label).join(' · ')}</span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      </section>

      <section className="kids-card" aria-labelledby="kids-shared">
        <div className="kids-card-head"><h3 id="kids-shared">Shared resources</h3></div>
        <p className="kids-muted kids-small">Curriculum-wide materials from the sheet, not tied to one lesson.</p>
        {data.schedule.sections.map((s) => (
          <div key={s.index} className="kids-shared-group">
            <h4>{s.title}</h4>
            {s.note && <p className="kids-muted kids-small">{s.note}</p>}
            {s.shared.length ? s.shared.map((l) => <LinkItem key={l.url} link={l} />) : <p className="kids-muted kids-small">None listed.</p>}
          </div>
        ))}
        <h4 className="kids-subhead">Worksheets</h4>
        <div className="kids-link-list">
          {WORKSHEETS.filter((w) => w.title in data.sheets).map((w) => (
            <a key={w.title} className="kids-link" href={`${data.spreadsheetUrl}#gid=${data.sheets[w.title]}`} target="_blank" rel="noopener noreferrer">
              <ExternalLink size={16} aria-hidden="true" />
              <span><small>{w.note}</small>{w.title}</span>
            </a>
          ))}
        </div>
      </section>

      <TrackerCard data={data} lesson={selected} onLesson={setSelected} onTracker={onTracker} notify={notify} />
    </div>
  )
}

function TrackerCard({ data, lesson, onLesson, onTracker, notify }: { data: KidsData; lesson: number; onLesson: (n: number) => void; onTracker: (t: Tracker) => void; notify: Notify }) {
  const t = data.tracker
  const entry = t.lessons.find((l) => l.lesson === lesson)
  const done = entry ? entry.tasks.filter((x) => x.status.trim() === 'Completed').length : 0
  const overall = useMemo(() => {
    const all = t.lessons.flatMap((l) => l.tasks)
    return { done: all.filter((x) => x.status.trim() === 'Completed').length, total: all.length }
  }, [t])
  return (
    <section className="kids-card kids-tracker" aria-labelledby="kids-tracker">
      <div className="kids-card-head">
        <h3 id="kids-tracker">Curriculum preparation</h3>
        <select className="kids-select" value={lesson} onChange={(e) => onLesson(Number(e.target.value))} aria-label="Tracker lesson">
          {t.lessons.map((l) => <option key={l.lesson} value={l.lesson}>Lesson {l.lesson}</option>)}
        </select>
      </div>
      <div className="kids-progress" aria-label={`Overall: ${overall.done} of ${overall.total} tasks completed`}>
        <span style={{ width: overall.total ? `${(overall.done / overall.total) * 100}%` : 0 }} />
      </div>
      <p className="kids-muted kids-small">All lessons: {overall.done} of {overall.total} tasks completed.</p>
      {!entry ? (
        <p className="kids-muted">Lesson {lesson} has no tasks in the Tracker.</p>
      ) : (
        <>
          <p className="kids-small"><strong>Lesson {lesson}:</strong> {done} of {entry.tasks.length} tasks completed</p>
          <datalist id="kids-tracker-people">{t.people.map((p) => <option key={p} value={p} />)}</datalist>
          <ul className="kids-tasks">
            {entry.tasks.map((task) => (
              <TaskRow key={`${lesson}:${task.row}:${task.person}:${task.status}`} task={task} lesson={lesson} tracker={t} writable={data.writable} onSaved={(next) => { onTracker(next); notify(`Tracker updated: Lesson ${lesson}, ${task.activity}.`) }} />
            ))}
          </ul>
          {t.strictPeople && <p className="kids-muted kids-small">The Tracker’s Person column only accepts names from its own list. A new name must be added to that list in Google Sheets first.</p>}
        </>
      )}
    </section>
  )
}

function TaskRow({ task, lesson, tracker, writable, onSaved }: { task: TrackerTask; lesson: number; tracker: Tracker; writable: boolean; onSaved: (t: Tracker) => void }) {
  const [person, setPerson] = useState(task.person)
  const [status, setStatus] = useState(task.status)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const dirty = person.trim() !== task.person || status !== task.status
  async function save() {
    setBusy(true)
    setError('')
    try {
      const r = await saveTask(lesson, task.row, { person: task.person, status: task.status }, { ...(person.trim() !== task.person && { person: person.trim() }), ...(status !== task.status && { status }) })
      onSaved(r.tracker)
    } catch (e) {
      const err = e as KidsApiError
      setError(err.code === 'conflict' ? `Changed in Google Sheets: now ${String(err.fields?.[0]?.sheet || 'empty')} · ${String(err.fields?.[1]?.sheet ?? '').trim()}. Refresh to see it.` : err.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <li>
      <span className="kids-task-name">{task.activity}</span>
      <input aria-label={`${task.activity}: person`} list="kids-tracker-people" value={person} disabled={!writable} onChange={(e) => setPerson(e.target.value)} placeholder="Name" />
      <select aria-label={`${task.activity}: status`} value={status} disabled={!writable} onChange={(e) => setStatus(e.target.value)}>
        {!tracker.statuses.includes(status) && <option value={status}>{status.trim() || '—'}</option>}
        {tracker.statuses.map((s) => <option key={s} value={s}>{s.trim()}</option>)}
      </select>
      <button type="button" className={(dirty ? primaryButton : secondaryButton) + ' kids-task-save'} disabled={!dirty || busy || !writable} onClick={() => void save()} aria-label={`Save ${task.activity}`}>
        {busy ? '…' : <Check size={16} aria-hidden="true" />}
      </button>
      {error && <p className="kids-task-error" role="alert"><AlertTriangle size={14} aria-hidden="true" /> {error}</p>}
    </li>
  )
}
