import { ChevronLeft, ChevronRight, History, NotebookPen, PencilLine, Printer, X } from 'lucide-react'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import '../poster/fonts.css'
import { useEditorName } from '../collab/identity'
import { primaryButton, secondaryButton } from '../components/ActionButtons'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Header } from '../components/Header'
import { ModuleLoading } from '../components/ModuleLoading'
import { MODULE_COPY, useModuleEntry, type ModuleState } from '../components/moduleEntry'
import { EditorNameDialog } from '../components/collab/EditorNameDialog'
import { MeetingMinutes } from '../components/service-review/MeetingMinutes'
import { MeetingMinutesEditor } from '../components/service-review/MeetingMinutesEditor'
import { PreviousLiturgy } from '../components/service-review/PreviousLiturgy'
import { ReviewHistory, StatusPill } from '../components/service-review/ReviewHistory'
import { Toast } from '../components/Toast'
import { useServiceReview } from '../hooks/useServiceReview'
import { setNavigationGuard } from '../lib/router'
import { ReviewConflictError } from '../services/serviceReviewRepository'
import type { ServiceReview } from '../types/serviceReview'
import { CopyMOM } from '../components/service-review/CopyMOM'
import { dateProblem, parseMOM } from '../utils/parseMOM'
import { addDays, formatServiceDate, isSunday } from '../utils/dateUtils'
import { Bar, Skeleton, TextLines } from '../components/Skeleton'
import { finalizeProblems, restoreReview, lastCompletedSunday, newReview, reviewStamp, sameContent } from '../utils/serviceReview'

type SaveKind = 'draft' | 'finalize' | 'changes'

// Same as the week arrows in Liturgy Planning.
const stepButton =
  'flex size-11 shrink-0 items-center justify-center rounded-md border border-control bg-surface text-muted ' +
  'transition-colors hover:border-faint hover:text-ink active:bg-raised sm:size-10'
const backupKey = (date: string) => `service-review:unsaved:${date}`

function readBackup(date: string): ServiceReview | null {
  try {
    const raw = localStorage.getItem(backupKey(date))
    return raw ? restoreReview(JSON.parse(raw)) : null
  } catch {
    return null
  }
}

function initialState() {
  const p = new URLSearchParams(window.location.search)
  const d = p.get('date')
  return {
    date: d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : lastCompletedSunday(),
    view: p.get('view') === 'history' ? ('history' as const) : ('review' as const),
  }
}

/** A read-only look at the previous review, over the current one (nothing is lost). */
function PreviousReviewDialog({ review, onClose }: { review: ServiceReview; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => ref.current?.showModal(), [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto hidden max-h-[min(85dvh,52rem)] w-[calc(100%-2rem)] max-w-2xl flex-col rounded-lg bg-surface p-0 text-ink shadow-[0_12px_32px_rgba(0,0,0,0.14)] backdrop:bg-black/30 open:flex"
    >
      <header className="flex items-start justify-between gap-4 border-b border-rule px-5 pt-5 pb-4 sm:px-6">
        <div>
          <h2 id={titleId} className="text-lg font-semibold">
            Previous review · {formatServiceDate(review.serviceDate)}
          </h2>
          <p className="mt-1 text-[13px] text-muted">For reference. Your current review is unchanged.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 flex size-9 shrink-0 items-center justify-center rounded-md text-faint hover:bg-raised hover:text-ink">
          <X className="size-5" strokeWidth={1.75} />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
        <MeetingMinutes key={review.serviceDate} review={review} />
      </div>
      <footer className="flex justify-end gap-2 border-t border-rule px-5 py-4 sm:px-6">
        <CopyMOM review={review} />
        <button type="button" onClick={onClose} className={primaryButton} autoFocus>
          Close
        </button>
      </footer>
    </dialog>
  )
}

export default function ServiceReviewPage({ onSignOut }: { onSignOut?: () => void }) {
  const [{ date, view }, setRoute] = useState(initialState)
  const { review, liturgy, previous, loading, error, reload, save, repo } = useServiceReview(date)
  const [history, setHistory] = useState<ModuleState>('loading')
  const entry = useModuleEntry(view === 'review' ? (error ? 'failed' : loading ? 'loading' : 'ready') : history)

  const { name: editorName, setName: setEditorName } = useEditorName()
  const [editing, setEditing] = useState<ServiceReview | null>(null)
  const [missing, setMissing] = useState<string[]>([])
  const [mobileTab, setMobileTab] = useState<'liturgy' | 'minutes'>('minutes')
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState<null | 'finalize' | 'editFinalized' | 'cancel'>(null)
  const [conflict, setConflict] = useState<{ current: ServiceReview | null; kind: SaveKind } | null>(null)
  const [showPrevious, setShowPrevious] = useState(false)
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null)
  const toastTimer = useRef<number | undefined>(undefined)

  const showToast = (message: string, tone: 'success' | 'error' = 'success', ms = 3000) => {
    window.clearTimeout(toastTimer.current)
    setToast({ message, tone })
    toastTimer.current = window.setTimeout(() => setToast(null), ms)
  }
  useEffect(() => () => window.clearTimeout(toastTimer.current), [])

  const parsed = useMemo(() => parseMOM(editing?.content ?? ''), [editing?.content])
  const mismatch = dateProblem(parsed, date)
  const withNames = (r: ServiceReview) => parsed.attendees.length ? { ...r, attendees: parsed.attendees } : r
  const dirty = !!editing && !sameContent(editing, review ?? newReview(date))
  const leaveMessage = 'You have unsaved changes in this service review. Leave anyway? They are kept on this device and offered again when you edit.'

  // Keep the URL in step (direct links, refresh, back button).
  useEffect(() => {
    const p = new URLSearchParams({ date })
    if (view === 'history') p.set('view', 'history')
    window.history.replaceState(null, '', `${window.location.pathname}?${p}`)
  }, [date, view])

  // Unsaved work is backed up on this device until it is saved or discarded.
  useEffect(() => {
    try {
      if (!editing) return
      if (dirty) localStorage.setItem(backupKey(editing.serviceDate), JSON.stringify(editing))
      else localStorage.removeItem(backupKey(editing.serviceDate))
    } catch {
      /* optional */
    }
  }, [editing, dirty])
  const dropBackup = (d: string) => {
    try {
      localStorage.removeItem(backupKey(d))
    } catch {
      /* optional */
    }
  }

  // Warn before leaving the page or the module with unsaved changes.
  useEffect(() => {
    if (!dirty) return
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onUnload)
    setNavigationGuard(() => window.confirm(leaveMessage))
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      setNavigationGuard(null)
    }
  }, [dirty])

  const go = useCallback(
    (next: { date?: string; view?: 'review' | 'history' }) => {
      if (busy) return
      if (next.date && next.date !== date && dirty && !window.confirm(leaveMessage)) return
      if (next.date && next.date !== date) {
        setEditing(null)
        setMissing([])
      }
      setRoute((r) => ({ date: next.date ?? r.date, view: next.view ?? r.view }))
    },
    [date, dirty, busy],
  )

  /* ---------- editing ---------- */

  const beginEdit = () => {
    const backup = readBackup(date)
    const base = review ?? newReview(date)
    if (backup && backup.serviceDate === date && backup.version === base.version && !sameContent(backup, base)) {
      setEditing(backup)
      showToast('Restored your unsaved changes from this device.')
    } else setEditing(structuredClone(base))
    setMissing([])
    setMobileTab('minutes')
  }

  const runSave = async (kind: SaveKind, draft = editing) => {
    if (!draft || busy || mismatch) return
    draft = withNames(draft)
    if (kind !== 'draft') {
      const problems = finalizeProblems(draft)
      if (problems.length) {
        setMissing(problems)
        showToast(`Before ${kind === 'finalize' ? 'finalizing' : 'saving'}, add: ${problems.join(', ')}.`, 'error', 4500)
        return
      }
    }
    setBusy(true)
    try {
      const status = kind === 'finalize' ? 'finalized' : kind === 'changes' ? (review?.status ?? 'draft') : 'draft'
      await save({ ...draft, status }, editorName)
      dropBackup(draft.serviceDate)
      setEditing(null)
      setMissing([])
      setConflict(null)
      showToast(kind === 'finalize' ? 'Service review finalized.' : kind === 'changes' ? 'Changes saved.' : 'Draft saved.')
    } catch (e) {
      if (e instanceof ReviewConflictError) setConflict({ current: e.current, kind })
      else showToast('Could not save. Your changes are kept on this device; check the connection and try again.', 'error', 5000)
    } finally {
      setBusy(false)
    }
  }

  const printable = editing ?? review
  const sunday = isSunday(date)

  /* ---------- layout ---------- */

  const minutesCard = (
    <section aria-labelledby="sr-minutes-heading" className="rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-rule px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h2 id="sr-minutes-heading" className="text-base font-semibold">
            Minutes of the meeting
          </h2>
          {review && !editing && <StatusPill status={review.status} />}
          {editing && <span className="text-[13px] text-muted">{dirty ? 'Unsaved changes' : 'Editing'}</span>}
        </div>
        {review && !editing && (
          <div className="flex w-full gap-2 sm:w-auto">
            <button type="button" onClick={() => (review.status === 'finalized' ? setConfirm('editFinalized') : beginEdit())} className={`${secondaryButton} flex-1 whitespace-nowrap max-sm:px-2 sm:flex-none`}>
              <PencilLine aria-hidden="true" className="size-4" strokeWidth={1.75} />
              Edit Minutes
            </button>
            <CopyMOM review={review} />
            <button type="button" onClick={() => window.print()} className={`${secondaryButton} shrink-0 px-3 sm:px-4`} title="Print or save as PDF" aria-label="Print or save as PDF">
              <Printer aria-hidden="true" className="size-4" strokeWidth={1.75} />
              <span className="sr-only sm:not-sr-only">Print / PDF</span>
            </button>
          </div>
        )}
      </div>

      {previous && (
        <div className="flex items-center justify-between gap-3 border-b border-rule bg-ground/60 px-4 py-2.5 text-[13px] sm:px-5">
          <span className="text-muted">Previous review: {formatServiceDate(previous.serviceDate)}</span>
          <button type="button" onClick={() => { setToast(null); setShowPrevious(true) }} className="font-medium text-accent hover:text-ink">
            Read
          </button>
        </div>
      )}

      <div className="px-3 py-4 sm:px-5 sm:py-5">
        {loading && (
          <Skeleton label="Loading…" className="py-1">
            <Bar kind="title" w="34%" />
            <TextLines count={3} />
            <Bar kind="title" w="28%" />
            <TextLines count={2} last="48%" />
          </Skeleton>
        )}
        {!loading && error && (
          <div role="alert" className="text-sm text-danger">
            Could not load this review: {error}{' '}
            <button type="button" onClick={() => void reload()} className="font-medium underline underline-offset-2">
              Try again
            </button>
          </div>
        )}
        {!loading && !error && editing && <MeetingMinutesEditor busy={busy} mom={parsed} review={editing} onChange={setEditing} missing={missing} />}
        {!loading && !error && !editing && review && (
          <>
            <MeetingMinutes key={review.serviceDate} review={review} />
            <p className="mt-6 text-[12px] text-muted">
              {review.updatedAt && `Last updated ${reviewStamp(review.updatedAt)}`}
              {review.updatedBy && ` by ${review.updatedBy}`}
              {review.status === 'finalized' && review.finalizedAt && ` · Finalized ${reviewStamp(review.finalizedAt)}`}
            </p>
          </>
        )}
        {!loading && !error && !editing && !review && (
          <div className="flex flex-col items-start gap-3 py-4">
            <NotebookPen aria-hidden="true" className="size-5 text-faint" strokeWidth={1.75} />
            <div>
              <p className="text-sm text-ink">No service review for {formatServiceDate(date)} yet.</p>
              <p className="mt-1 text-sm text-muted">Start the minutes for this Sunday’s review meeting.</p>
            </div>
            <button type="button" onClick={beginEdit} className={primaryButton}>
              <NotebookPen aria-hidden="true" className="size-4" strokeWidth={1.75} />
              Create Service Review
            </button>
          </div>
        )}
      </div>

      {editing && (
        <div className="review-actions bottom-0 grid max-sm:[&>button]:px-2 grid-cols-2 gap-2 max-sm:[&>button:nth-child(3)]:col-span-2 sm:flex rounded-b-lg border-t border-rule bg-surface px-4 py-3 sm:flex-row sm:items-center sm:justify-end sm:px-5">
          <button type="button" onClick={() => (dirty ? setConfirm('cancel') : setEditing(null))} disabled={busy} className={secondaryButton}>
            Cancel Editing
          </button>
          {review?.status === 'finalized' ? (
            <button type="button" onClick={() => void runSave('changes')} disabled={busy || mismatch} className={`${primaryButton} disabled:opacity-60`}>
              {busy ? 'Saving…' : 'Save Minutes'}
            </button>
          ) : (
            <>
              <button type="button" onClick={() => void runSave('draft')} disabled={busy || mismatch} className={secondaryButton}>
                {busy ? 'Saving…' : 'Save Minutes'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const problems = finalizeProblems(withNames(editing))
                  if (problems.length) {
                    setMissing(problems)
                    showToast(`Before finalizing, add: ${problems.join(', ')}.`, 'error', 4500)
                  } else setConfirm('finalize')
                }}
                disabled={busy || mismatch}
                className={`${primaryButton} disabled:opacity-60`}
              >
                Finalize Review
              </button>
            </>
          )}
        </div>
      )}
    </section>
  )

  return (
    <div className="workspace review-page min-h-dvh" data-module={entry.attr}>
      <Header onSignOut={() => { if (!dirty || window.confirm(leaveMessage)) onSignOut?.() }} module="review" />
      <ModuleLoading
        state={entry.state}
        {...MODULE_COPY.review}
        error={error ? 'Could not load this review: ' + error : undefined}
        onRetry={view === 'review' ? reload : () => window.location.reload()}
      />

      <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-6 print:hidden">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">Service Review</h2>
            <p className="mt-1 text-sm text-muted">Review previous worship services and planning discussions.</p>
          </div>
          <div className="flex w-full items-center gap-2 max-[374px]:gap-1.5 sm:w-auto">
            <div className="flex min-w-0 flex-1 items-center gap-2 max-[374px]:gap-1.5 sm:flex-none">
              <button type="button" onClick={() => go({ date: addDays(date, -7), view: 'review' })} aria-label="Previous week" className={stepButton}>
                <ChevronLeft className="size-4" strokeWidth={1.75} />
              </button>
              <label htmlFor="review-service-date" className="sr-only">
                Service date
              </label>
              <input
                id="review-service-date"
                type="date"
                value={date}
                onChange={(e) => e.target.value && go({ date: e.target.value, view: 'review' })}
                className="h-11 min-w-0 flex-1 rounded-md border border-control bg-surface px-3 max-[374px]:px-2 text-[15px] tabular-nums hover:border-faint focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 sm:h-10 sm:flex-none sm:text-sm"
              />
              <button type="button" onClick={() => go({ date: addDays(date, 7), view: 'review' })} aria-label="Next week" className={stepButton}>
                <ChevronRight className="size-4" strokeWidth={1.75} />
              </button>
            </div>
            <button
              type="button"
              onClick={() => go({ view: view === 'history' ? 'review' : 'history' })}
              aria-pressed={view === 'history'}
              aria-label={view === 'history' ? 'Back to Review' : 'History'}
              className={`${secondaryButton} shrink-0 px-3 sm:px-4`}
            >
              <History aria-hidden="true" className="size-4" strokeWidth={1.75} />
              <span className="hidden min-[440px]:inline">{view === 'history' ? 'Back to Review' : 'History'}</span>
            </button>
          </div>
        </div>

        {!sunday && view === 'review' && (
          <p className="mt-3 text-[13px] text-notice-ink">{formatServiceDate(date)} is not a Sunday.</p>
        )}

        {view === 'history' ? (
          <div className="mt-5">
            <ReviewHistory onStartup={entry.state === 'ready' ? undefined : setHistory} repo={repo} onOpen={(d) => go({ date: d, view: 'review' })} />
          </div>
        ) : (
          <>
            <div className="mt-5 flex rounded-md bg-raised p-1 lg:hidden" role="tablist" aria-label="Show">
              {(
                [
                  ['minutes', 'Meeting Minutes'],
                  ['liturgy', 'Liturgy'],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={mobileTab === tab}
                  onClick={() => setMobileTab(tab)}
                  className={`h-10 flex-1 rounded text-sm font-medium transition-colors ${mobileTab === tab ? 'bg-surface text-ink shadow-[0_1px_2px_rgba(0,0,0,0.06)]' : 'text-muted'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="mt-4 grid grid-cols-1 gap-6 lg:mt-5 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-8">
              <div className={`${mobileTab === 'liturgy' ? '' : 'hidden'} lg:block`}>
                <div className="lg:sticky lg:top-6">
                  <PreviousLiturgy date={date} liturgy={liturgy} loading={loading} />
                </div>
              </div>
              <div className={`${mobileTab === 'minutes' ? '' : 'hidden'} lg:block`}>{minutesCard}</div>
            </div>
          </>
        )}
      </main>

      {/* A4 print / Save as PDF: only the minutes, without any controls. */}
      {printable && (
        <div className="hidden print:block">
          <MeetingMinutes review={printable} print />
        </div>
      )}

      {showPrevious && previous && <PreviousReviewDialog review={previous} onClose={() => setShowPrevious(false)} />}

      <ConfirmDialog
        open={confirm === 'finalize'}
        title="Finalize this service review?"
        message="The minutes will be marked final. They can still be edited later, with confirmation."
        confirmLabel="Finalize Review"
        onConfirm={() => {
          setConfirm(null)
          void runSave('finalize')
        }}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'editFinalized'}
        title="Edit a finalized review?"
        message="These minutes were finalized. Your changes replace them when you save."
        confirmLabel="Edit Minutes"
        onConfirm={() => {
          setConfirm(null)
          beginEdit()
        }}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'cancel'}
        title="Discard your changes?"
        message="The changes you made since opening the editor will be lost."
        confirmLabel="Discard Changes"
        onConfirm={() => {
          setConfirm(null)
          if (editing) dropBackup(editing.serviceDate)
          setEditing(null)
          setMissing([])
        }}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={!!conflict}
        title="This review changed on another device"
        message={
          conflict?.current
            ? `It was saved${conflict.current.updatedBy ? ` by ${conflict.current.updatedBy}` : ''}${conflict.current.updatedAt ? ` at ${reviewStamp(conflict.current.updatedAt)}` : ''}. Saving now would replace that version.`
            : 'Another device saved this review first.'
        }
        confirmLabel="Replace with Mine"
        onConfirm={() => {
          if (!conflict || !editing) return
          const kind = conflict.kind
          const rebased = { ...editing, version: conflict.current?.version ?? 0 }
          setEditing(rebased)
          setConflict(null)
          void runSave(kind, rebased)
        }}
        onCancel={() => setConflict(null)}
      >
        <button
          type="button"
          className="mt-3 text-sm font-medium text-accent underline underline-offset-2 hover:text-ink"
          onClick={() => {
            if (editing) dropBackup(editing.serviceDate)
            setEditing(null)
            setConflict(null)
            void reload()
            showToast('Showing the latest saved review.')
          }}
        >
          Discard mine and show theirs
        </button>
      </ConfirmDialog>
      {/* Opened straight on Service Review: ask for a name here too (it labels who saved). */}
      <EditorNameDialog open={entry.state === 'ready' && !editorName} current={editorName} onSave={setEditorName} />
      <Toast message={showPrevious ? null : toast?.message ?? null} tone={toast?.tone} />
    </div>
  )
}
