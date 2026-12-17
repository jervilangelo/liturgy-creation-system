import { useRef, useState, type ComponentProps, type FormEvent } from 'react'
import { Bell, Plus, X } from 'lucide-react'
import { EDITOR_NAMES } from '../collab/identity'
import { useReminders } from '../hooks/useReminders'
import type { Reminder } from '../types/reminder'
import { indicator, sortedReminders } from '../utils/reminders'
import { Header } from './Header'
import { primaryButton, secondaryButton } from './ActionButtons'

const dates = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeZone: 'Asia/Manila' })
const stamps = new Intl.DateTimeFormat('en-PH', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Manila',
})
const tones = {
  'Due today': 'text-notice-ink bg-notice-bg',
  Overdue: 'text-danger bg-danger-soft',
  Upcoming: 'text-muted bg-raised',
  Approved: 'text-success bg-success-soft',
}
type Action =
  | { kind: 'Add Reminder'; item?: undefined; id: string }
  | { kind: 'Edit' | 'Mark as Approved' | 'Reopen'; item: Reminder }
const input = 'mt-1 block min-h-11 w-full min-w-0 rounded-md border border-control bg-surface px-3 text-base'

export function ReminderHeader({
  name,
  status,
  ...props
}: ComponentProps<typeof Header> & { name: string | null }) {
  const { rows, today, error, loaded, loading, refresh, save } = useReminders(true)
  const { active, resolved } = sortedReminders(rows)
  const due = active.filter((r) => r.reminder_date <= today)
  const dialog = useRef<HTMLDialogElement>(null)
  const [history, setHistory] = useState(false)
  const [action, setAction] = useState<Action>()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const show = () => {
    setAction(undefined)
    setFailure('')
    setHistory(false)
    void refresh()
    dialog.current?.showModal()
  }
  const item = action?.item
  const approve = action?.kind === 'Mark as Approved'
  const reopen = action?.kind === 'Reopen'
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!action || busy) return
    const data = new FormData(e.currentTarget)
    const field = (key: string) => String(data.get(key) ?? '').trim()
    const fields = { title: field('title'), description: field('description'), reminder_date: field('date') }
    const member = field('member')
    if (((!item || approve) && !member) || (!approve && !reopen && !fields.title)) {
      setFailure('Enter a name and title where required.')
      return
    }
    setBusy(true)
    setFailure('')
    try {
      const message = await save(
        action.kind === 'Add Reminder'
          ? { ...fields, created_by: member, id: action.id }
          : approve
            ? {
                version: action.item.version,
                status: 'approved',
                approved_by: member,
                resolution_note: field('note') || null,
              }
            : reopen
              ? { version: action.item.version, status: 'pending' }
              : { version: action.item.version, ...fields },
        item?.id,
      )
      if (message) {
        setFailure(message)
        return
      }
      setAction(undefined)
      setHistory(false)
    } catch {
      setFailure('The save was not confirmed. Retry with this form.')
    } finally {
      setBusy(false)
    }
  }
  const list = history ? resolved : active
  return (
    <>
      <Header
        {...props}
        status={
          <>
            {status}
            <button
              aria-label={
                'Reminders, ' +
                (loaded
                  ? active.length + ' pending' + (error ? ', possibly outdated' : '')
                  : error
                    ? 'count unavailable'
                    : 'loading')
              }
              title="Reminders"
              className="relative grid size-11 shrink-0 place-items-center rounded-md hover:bg-raised"
              onClick={show}
            >
              <Bell size={18} />
              {!!active.length && (
                <span
                  className={
                    'absolute top-0 right-0 min-w-4 rounded-full px-1 text-[11px] font-semibold ' +
                    (due.length ? 'bg-danger-badge text-danger' : 'bg-primary text-on-primary')
                  }
                >
                  {active.length}
                </span>
              )}
              {error && (
                <span aria-label="Refresh failed" className="absolute bottom-0 text-xs text-danger">
                  !
                </span>
              )}
            </button>
          </>
        }
      />
      {!!due.length && (
        <div className="reminder-banner mx-auto max-w-6xl px-4 pt-3 sm:px-6 print:hidden">
          <button
            onClick={show}
            className={
              'flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-sm ' +
              tones[indicator(due[0], today)]
            }
          >
            <span className="shrink-0 font-medium">{indicator(due[0], today)}</span>
            <span className="truncate">{due[0].title}</span>
            <span className="ml-auto shrink-0 underline">View all ({due.length})</span>
          </button>
        </div>
      )}
      <dialog
        ref={dialog}
        aria-label="Reminders & Action Items"
        onCancel={(e) => {
          if (busy) e.preventDefault()
        }}
        className="m-auto max-h-[90dvh] w-[calc(100%-1rem)] max-w-lg rounded-xl bg-surface text-sm text-ink shadow-xl backdrop:bg-black/30"
      >
        <div className="sticky top-0 flex items-center justify-between gap-2 border-b border-rule bg-surface px-4 py-2">
          <h2 className="text-base font-semibold">Reminders &amp; Action Items</h2>
          <button
            className="grid size-11 place-items-center"
            aria-label="Close reminders"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        <div className="space-y-3 p-4">
          {loading && <p role="status">Refreshing reminders…</p>}
          {error && (
            <p role="alert">
              {error} {loaded ? 'Counts may be out of date. ' : ''}
              <button className="underline" onClick={() => void refresh()}>
                Retry
              </button>
            </p>
          )}
          {action ? (
            <form key={action.kind} onSubmit={submit} className="grid min-w-0 gap-4">
              <h3 className="font-semibold wrap-anywhere">
                {action.kind}
                {item ? ' · ' + item.title : ''}
              </h3>
              {approve || reopen ? (
                <p>
                  {approve
                    ? 'Confirm this item is resolved for the planning team.'
                    : 'Return this item to Active and clear its current approval?'}
                </p>
              ) : (
                <>
                  <label>
                    Title
                    <input
                      autoFocus
                      className={input}
                      name="title"
                      required
                      maxLength={180}
                      defaultValue={item?.title}
                    />
                  </label>
                  <label>
                    Description
                    <textarea
                      className={input + ' py-2'}
                      rows={3}
                      name="description"
                      maxLength={4000}
                      defaultValue={item?.description}
                    />
                  </label>
                  <label>
                    Reminder date
                    <input
                      className={input}
                      name="date"
                      type="date"
                      required
                      defaultValue={item?.reminder_date ?? today}
                    />
                  </label>
                </>
              )}
              {(!item || approve) && (
                <label>
                  {approve ? 'Approved by' : 'Created by'}
                  <input
                    className={input}
                    name="member"
                    list="reminder-members"
                    required
                    maxLength={100}
                    defaultValue={name ?? ''}
                    placeholder="Select or enter a name"
                  />
                  <datalist id="reminder-members">
                    {EDITOR_NAMES.map((value) => (
                      <option key={value} value={value} />
                    ))}
                  </datalist>
                </label>
              )}
              {approve && (
                <label>
                  Resolution note
                  <textarea className={input + ' py-2'} name="note" maxLength={1000} />
                </label>
              )}
              {failure && (
                <p role="alert" className="text-danger">
                  {failure}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  className={secondaryButton}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setAction(undefined)
                    setFailure('')
                  }}
                >
                  Cancel
                </button>
                <button type="submit" disabled={busy} className={primaryButton}>
                  {busy ? 'Saving…' : approve ? 'Confirm approval' : reopen ? 'Confirm reopen' : 'Save reminder'}
                </button>
              </div>
            </form>
          ) : (
            <>
              <button
                className={primaryButton}
                onClick={() => setAction({ kind: 'Add Reminder', id: crypto.randomUUID() })}
              >
                <Plus size={16} />
                Add Reminder
              </button>
              <div className="flex gap-2">
                {[loaded ? 'Active (' + active.length + ')' : 'Active', 'Resolved'].map((t, i) => (
                  <button
                    key={i}
                    aria-pressed={history === !!i}
                    className={
                      'min-h-11 rounded-md px-3 ' +
                      (history === !!i ? 'bg-accent-soft font-medium text-accent' : 'text-muted')
                    }
                    onClick={() => setHistory(!!i)}
                  >
                    {t}
                  </button>
                ))}
              </div>
              {loaded && !loading && !list.length && !error && (
                <p className="py-4 text-muted">No {history ? 'resolved' : 'active'} reminders.</p>
              )}
              <ul className="divide-y divide-rule">
                {list.map((r) => {
                  const label = indicator(r, today)
                  return (
                    <li key={r.id} className="space-y-2 py-4 wrap-anywhere">
                      <div className="flex items-center gap-2 text-xs">
                        <span className={'rounded px-2 py-1 ' + tones[label]}>{label}</span>
                        {dates.format(new Date(r.reminder_date))}
                      </div>
                      <h3 className="font-semibold">{r.title}</h3>
                      {r.description.length > 200 ? (
                        <details>
                          <summary className="cursor-pointer text-muted">Description</summary>
                          <p className="whitespace-pre-wrap">{r.description}</p>
                        </details>
                      ) : (
                        <p className="whitespace-pre-wrap">{r.description}</p>
                      )}
                      <p className="text-xs text-muted">
                        Created by {r.created_by} · {stamps.format(new Date(r.created_at))}
                      </p>
                      {r.approved_at && (
                        <>
                          <p className="text-xs text-muted">
                            Approved by {r.approved_by} · {stamps.format(new Date(r.approved_at))}
                          </p>
                          <p className="whitespace-pre-wrap">{r.resolution_note}</p>
                        </>
                      )}
                      <div className="flex gap-3">
                        <button
                          className={secondaryButton}
                          onClick={() => setAction({ kind: history ? 'Reopen' : 'Mark as Approved', item: r })}
                        >
                          {history ? 'Reopen' : 'Mark as Approved'}
                        </button>
                        {!history && (
                          <button className="min-h-11 px-2" onClick={() => setAction({ kind: 'Edit', item: r })}>
                            Edit
                          </button>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </div>
      </dialog>
    </>
  )
}
