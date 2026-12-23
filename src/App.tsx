import { ClipboardList, History, Image, Copy, Eye, Music, PencilLine } from 'lucide-react'
import { useCreedHistory } from './hooks/useCreedHistory'
import { creedAdvice } from './utils/creedRotation'
import { useWide } from './hooks/useWide'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { ModuleLoading } from './components/ModuleLoading'
import { MODULE_COPY, useModuleEntry } from './components/moduleEntry'
import { useDraft } from './collab/useDraft'
import type { Module } from './lib/router'
import { useEditorName } from './collab/identity'
import { ActionButtons, primaryButton } from './components/ActionButtons'
import { PresenceIndicator, SaveStatus } from './components/collab/CollabStatus'
import { EditorNameDialog } from './components/collab/EditorNameDialog'
import { ArrivalToasts } from './components/collab/ArrivalToasts'
import { usePlanners } from './services/planners'
import { CompletionIndicator } from './components/CompletionIndicator'
import { ConfirmDialog } from './components/ConfirmDialog'
import { ReminderHeader } from './components/ReminderHeader'
import { Header } from './components/Header'
import { LiturgyForm } from './components/LiturgyForm'
import { LiturgyPreview } from './components/LiturgyPreview'
import { SaveLiturgy } from './components/SaveLiturgy'
import { ServiceSettings } from './components/ServiceSettings'
import { Toast } from './components/Toast'
import { FIELDS, TEMPLATES, templateFields } from './config/templates'
import { useSavedLiturgy } from './hooks/useSavedLiturgy'
import { useSongLibrary } from './hooks/useSongLibrary'
import { useRotation } from './hooks/useRotation'
import { RotationHint } from './components/rotation/RotationHint'
import { RotationToolbar } from './components/rotation/RotationToolbar'
import { optionsFor, useVolunteerLists } from './services/volunteers'
import { ROLE_LABEL, isUnavailable, type Role } from './utils/rotation'
import { LiturgyConflictError, type SavedLiturgy } from './services/liturgyRepository'
import { copyText } from './utils/clipboard'
import { formatServiceDate, isSunday } from './utils/dateUtils'
import { completion, formatLiturgy, renderLiturgy } from './utils/formatLiturgy'
import { buildSavedLiturgy, missingFields } from './utils/saveLiturgy'
import { resolvedValue } from './utils/fieldValues'
import type { TemplateId } from './types/liturgy'

type MobileView = 'edit' | 'preview'
type PreviewTab = 'text' | 'poster' | 'song'

// The poster (renderer, Lora font, 3000 px background) loads only when its tab is opened.
const PosterPreview = lazy(() => import('./components/PosterPreview'))
const SongPreview = lazy(() => import('./components/song/SongPreview'))
/** Song Preview stays switched off until YouTube search is set up (VITE_SONG_PREVIEW=on). */
const SONG_PREVIEW_ON = import.meta.env.VITE_SONG_PREVIEW === 'on'
const AvailabilitySheet = lazy(() => import('./components/rotation/AvailabilitySheet').then((m) => ({ default: m.AvailabilitySheet })))
const isRole = (id: string): id is Role => id === 'serviceLeader' || id === 'scriptureReader'

export default function App({ onSignOut, module, active = true }: {
  onSignOut?: () => void
  module?: Module
  active?: boolean
}) {
  const { name: editorName, setName: setEditorName } = useEditorName()
  const [nameDialog, setNameDialog] = useState(false)
  const planners = usePlanners()
  // A remembered profile that an administrator deactivated asks the planner to choose again.
  const retired = !!editorName && planners.source === 'database' && planners.find(editorName)?.active === false
  const { draft, setDate, setTemplate, setValue, clearValue, clearAll, loadSaved, collab } = useDraft(editorName)
  const [templateChange, setTemplateChange] = useState<{ id: TemplateId; lost: string[] } | null>(null)
  const [reopenOpen, setReopenOpen] = useState(false)
  const finalized = collab?.status === 'finalized'
  const locked = !!collab && (!collab.ready || finalized)
  const [conflict, setConflict] = useState<{ current: SavedLiturgy | null } | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [mobileView, setMobileView] = useState<MobileView>('edit')
  const [previewTab, setPreviewTab] = useState<PreviewTab>('text')
  // Once opened, Song Preview stays mounted (hidden) so the video and position survive tab switches.
  const [songOpened, setSongOpened] = useState(false)
  const wide = useWide()
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null)
  const toastTimer = useRef<number | undefined>(undefined)
  const library = useSongLibrary()
  const saved = useSavedLiturgy(draft.date)
  const waitingForDraft = collab && !collab.ready
  const failed = (waitingForDraft && collab.saveError) || saved.loadError || library.status === 'error'
  const loading = waitingForDraft || saved.loading || library.status === 'loading'
  const entry = useModuleEntry(failed ? 'failed' : loading ? 'loading' : 'ready')
  // Another module can open a given Sunday here (Miscellaneous → Open Liturgy Planning).
  useEffect(() => {
    if (!active) return
    const date = new URLSearchParams(window.location.search).get('date')
    if (!date) return
    window.history.replaceState(null, '', window.location.pathname)
    if (isSunday(date)) setDate(date)
  }, [active, setDate])

  const [saveOpen, setSaveOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [showErrors, setShowErrors] = useState(false)

  const template = TEMPLATES[draft.templateId]
  const rotation = useRotation(draft.date, draft.templateId, draft.values)
  useVolunteerLists() // re-render when the Admin Console changes the Service Leader or Reader lists
  const [availabilityOpen, setAvailabilityOpen] = useState(false)
  const assist = rotation.available
    ? {
        unavailable: (id: string) =>
          isRole(id) && rotation.enabled ? new Set(optionsFor(id).filter((m) => isUnavailable(m, draft.date, rotation.declarations))) : undefined,
        note: (id: string) =>
          isRole(id) ? (
            <RotationHint
              suggestion={rotation.suggestions?.[id]}
              conflict={rotation.conflicts[id]}
              value={draft.values[id] ?? ''}
              loading={rotation.loading}
              locked={locked}
              onApply={(member) => setValue(id, member)}
              onReview={() => setAvailabilityOpen(true)}
            />
          ) : null,
        toolbar: (
          <RotationToolbar
            rotation={rotation}
            values={draft.values}
            locked={locked}
            onApply={(role, member) => setValue(role, member)}
            onOpen={() => setAvailabilityOpen(true)}
          />
        ),
      }
    : undefined
  // Last Sunday creed: suggest the other creed after the last finalized one, once per date and only
  // into an empty field, so a planner's choice (or a saved draft) is never overwritten.
  const creedHistory = useCreedHistory(draft.date, draft.templateId === 'creed')
  const creed = useMemo(() => creedAdvice(draft.date, creedHistory.record), [draft.date, creedHistory.record])
  const creedFilled = useRef(new Set<string>())
  const draftReady = collab ? collab.ready : true
  useEffect(() => {
    if (draft.templateId !== 'creed' || !draftReady || locked || creedHistory.loading || !creed.suggestion) return
    if (creedFilled.current.has(draft.date)) return
    creedFilled.current.add(draft.date)
    if (!(draft.values.creed ?? '').trim()) setValue('creed', creed.suggestion)
  }, [draft.templateId, draft.date, draft.values.creed, draftReady, locked, creedHistory.loading, creed.suggestion, setValue])
  const creedNote = draft.templateId === 'creed' && (
    <p className="creed-history">
      <History aria-hidden="true" size={13} strokeWidth={1.9} />
      <span>{creedHistory.loading ? 'Checking the last creed reading…' : creedHistory.failed ? 'The previous creed reading could not be checked.' : creed.reference}</span>
      {!creedHistory.loading && creed.suggestion && draft.values.creed === creed.suggestion && <span className="creed-auto">Auto-suggested</span>}
    </p>
  )
  const blocks = useMemo(() => renderLiturgy(template, draft.date, draft.values), [template, draft.date, draft.values])
  const { filled, total } = completion(template, draft.values)
  const hasValues = Object.values(draft.values).some((v) => v && v.trim() !== '')
  const text = useMemo(() => formatLiturgy(template, draft.date, draft.values), [template, draft.date, draft.values])
  const isKnownSong = library.songs.length > 0 ? (title: string) => !!library.find(title) : null
  const missing = missingFields(template, draft.values, isKnownSong)
  const invalid = new Set(showErrors ? missing : [])
  const dirty = !!saved.record && (saved.record.text !== text || saved.record.templateId !== template.id)

  useEffect(() => () => window.clearTimeout(toastTimer.current), [])

  // Another device finalized or reopened this date: refresh the saved record shown here.
  const reloadSaved = saved.reload
  useEffect(() => {
    if (active && collab?.ready) void reloadSaved()
  }, [collab?.status, collab?.finalizedAt, collab?.ready, active, reloadSaved])
  // Finalization is announced before the finalizing device has stored the record; look again
  // a few times (bounded) until it appears.
  const awaitingRecord = !!collab && collab.status === 'finalized' && !saved.loading && !saved.record
  useEffect(() => {
    if (!awaitingRecord) return
    let tries = 0
    const t = window.setInterval(() => {
      if (++tries > 10) window.clearInterval(t)
      else void reloadSaved()
    }, 3000)
    return () => window.clearInterval(t)
  }, [awaitingRecord, reloadSaved])

  /** Switching template asks first when filled fields would drop out of the liturgy. */
  const handleTemplateChange = (id: TemplateId) => {
    const next = new Set(templateFields(TEMPLATES[id]))
    const lost = templateFields(template)
      .filter((f) => !next.has(f) && resolvedValue(f, draft.values))
      .map((f) => FIELDS[f].formLabel + (FIELDS[f].hint ? ` (${FIELDS[f].hint})` : ''))
    if (lost.length) setTemplateChange({ id, lost })
    else setTemplate(id)
  }

  const showToast = (message: string, tone: 'success' | 'error' = 'success', ms = 2600) => {
    window.clearTimeout(toastTimer.current)
    setToast({ message, tone })
    toastTimer.current = window.setTimeout(() => setToast(null), ms)
  }

  const handleCopy = async () => {
    try {
      await copyText(text)
      showToast('Liturgy copied to clipboard.')
    } catch {
      showToast('Could not copy. Select the preview text and copy it manually.', 'error')
    }
  }

  const handleSaveClick = async () => {
    if (collab) {
      if (finalized) return
      // Make sure every edit made here is in the shared draft before finalizing.
      const flushed = await collab.flush()
      if (!flushed) {
        showToast(
          collab.conflictCount > 0 ? 'Resolve the highlighted conflicts before saving.' : 'Some changes are not saved yet. Check the connection and try again.',
          'error',
          4000,
        )
        return
      }
    }
    if (missing.length > 0) {
      setShowErrors(true)
      setMobileView('edit')
      showToast(`Complete the ${missing.length === 1 ? 'highlighted field' : `${missing.length} highlighted fields`} before saving.`, 'error', 3500)
      document.getElementById(`field-${missing[0]}`)?.focus()
      return
    }
    // Availability may have changed since the form loaded: check again before finalizing.
    if (rotation.enabled) {
      let unavailable: Role[]
      try {
        unavailable = await rotation.revalidate(draft.values)
      } catch {
        showToast('Could not check availability. Check the connection and try again.', 'error', 4000)
        return
      }
      if (unavailable.length) {
        setMobileView('edit')
        showToast(`${draft.values[unavailable[0]]} is unavailable on this date. Choose another ${ROLE_LABEL[unavailable[0]]} before finalizing.`, 'error', 4500)
        document.getElementById(`field-${unavailable[0]}`)?.focus()
        return
      }
    }
    setSaveOpen(true)
  }

  const handleConfirmSave = async (base: SavedLiturgy | null = saved.record) => {
    setSaveOpen(false)
    setConflict(null)
    setSaving(true)
    let claimed = false
    try {
      if (collab) {
        // Claim finalization once; another device finalizing at the same moment gets a clear message.
        const claim = await collab.finalize()
        if (!claim.ok) {
          showToast(
            claim.reason === 'finalized'
              ? `${claim.by ?? 'Someone'} already finalized this liturgy.`
              : claim.reason === 'changed'
                ? 'Someone changed the liturgy just now. Review the latest values and save again.'
                : 'Could not finalize the liturgy. Check the connection and try again.',
            'error',
            4500,
          )
          return
        }
        claimed = true
      }
      const record = buildSavedLiturgy(draft, template, library.songs.map((s) => s.title), base)
      const result = await saved.save(record, base?.version ?? null)
      if (record.sync.status !== 'synced' && result.sync.syncedAt) library.refresh({ force: true })
      setShowErrors(false)
      showToast(
        result.sync.status === 'synced' ? 'Liturgy saved successfully.' : 'Liturgy saved. Google Sheets synchronization pending.',
        result.sync.status === 'synced' ? 'success' : 'error',
        3500,
      )
      // CPP: new songs go into the official SongList (safe to repeat; Song Suggestion shows the outcome).
      if (draft.templateId === 'cpp' && (draft.values.cppSong1Mode === 'new' || draft.values.cppSong2Mode === 'new')) {
        const values = { ...draft.values } as Record<string, string>
        void import('./services/songSuggestions')
          .then((m) => m.registerFinalizedCpp(draft.date, values))
          .then((results) => {
            const added = results.filter((r) => r.status === 'registered').length
            const stuck = results.some((r) => r.status === 'failed' || r.status === 'pending')
            if (stuck) showToast('Liturgy saved. Adding the new songs to the SongList is pending; retry from Song Suggestion.', 'error', 5000)
            else if (added) {
              showToast(added === 1 ? 'New CPP song added to the SongList.' : 'New CPP songs added to the SongList.', 'success', 3500)
              library.refresh({ force: true })
            }
          })
          .catch(() => showToast('Liturgy saved. Adding the new songs to the SongList is pending; retry from Song Suggestion.', 'error', 5000))
      }
    } catch (e) {
      if (claimed) await collab?.reopen() // the save failed: undo the finalization
      if (e instanceof LiturgyConflictError) setConflict({ current: e.current })
      else showToast('Could not save the liturgy. Check the connection and try again. Nothing was sent to Google Sheets.', 'error', 4500)
    } finally {
      setSaving(false)
    }
  }

  const handleRetrySync = async () => {
    const result = await saved.retrySync()
    if (result?.sync.syncedAt && result.sync.status !== 'pending') library.refresh({ force: true })
    if (result?.sync.status === 'synced') showToast('Last Sung dates updated in Google Sheets.')
  }

  const handleClearAll = () => {
    clearAll()
    setConfirmOpen(false)
  }

  return (
    <div className="workspace planner min-h-dvh pb-24 lg:pb-0" data-module={entry.attr}>
      {module==='planning' && active ? <ReminderHeader savedDate={saved.record?.date} name={editorName} onSignOut={onSignOut} module={module} status={collab && <PresenceIndicator collab={collab} onChangeName={() => setNameDialog(true)} />} /> : <Header module={module} onSignOut={onSignOut}/>}
      <ModuleLoading state={entry.state} {...MODULE_COPY.planning} />

      <main className="mx-auto grid grid-cols-1 gap-4 p-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className={`space-y-4 ${mobileView === 'edit' ? '' : 'hidden'} lg:block`}>
          <ServiceSettings
            date={draft.date}
            templateId={draft.templateId}
            templateOverridden={draft.templateOverridden}
            onDateChange={setDate}
            onTemplateChange={handleTemplateChange}
            status={collab && <SaveStatus collab={collab} />}
            locked={locked}
          />
          <LiturgyForm
            template={template}
            values={draft.values}
            library={library}
            invalid={invalid}
            onChange={setValue}
            onClear={clearValue}
            collab={collab ?? undefined}
            locked={locked}
            assist={assist}
            notes={creedNote ? { creed: creedNote } : undefined}
            footer={
              <SaveLiturgy
                record={saved.record}
                dirty={dirty}
                missing={missing.length}
                saving={saving}
                syncing={saved.syncing}
                loading={saved.loading}
                loadError={saved.loadError}
                onSave={() => void handleSaveClick()}
                finalized={finalized ? { by: collab?.finalizedBy ?? null, at: collab?.finalizedAt ?? null } : null}
                onReopen={collab ? () => setReopenOpen(true) : undefined}
                schedule={saved.schedule}
                onRetrySchedule={saved.retrySchedule}
                onRetrySync={handleRetrySync}
              />
            }
          />
        </div>

        <aside
          aria-labelledby="preview-heading"
          className={`${mobileView === 'preview' ? '' : 'hidden'} lg:block`}
        >
          <div className="rounded-lg border border-line bg-surface preview-card">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-rule px-4 py-3 sm:px-5">
              <h2 id="preview-heading" className="sr-only">
                Preview
              </h2>
              <div className="preview-tabs inline-grid shrink-0 grid-flow-col auto-cols-fr rounded-md bg-raised p-1" role="tablist" aria-label="Preview type">
                {(
                  [
                    ['text', 'Text Preview'],
                    ['poster', 'Poster Preview'],
                    ['song', 'Song Preview'],
                  ] as const
                ).map(([tab, label]) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    id={`tab-${tab}`}
                    aria-selected={previewTab === tab}
                    aria-controls={`panel-${tab}`}
                    disabled={tab === 'song' && !SONG_PREVIEW_ON}
                    title={tab === 'song' && !SONG_PREVIEW_ON ? 'Song Preview isn’t available yet' : undefined}
                    aria-label={tab === 'song' && !SONG_PREVIEW_ON ? 'Song Preview, not available yet' : undefined}
                    onClick={() => {
                      if (tab === 'song' && !SONG_PREVIEW_ON) return
                      setPreviewTab(tab)
                      if (tab === 'song') setSongOpened(true)
                    }}
                    className={
                      'h-10 whitespace-nowrap rounded px-2.5 sm:h-9 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:text-muted ' +
                      (previewTab === tab ? 'bg-surface text-ink shadow-[0_1px_2px_rgba(0,0,0,0.06)]' : 'text-muted hover:text-ink')
                    }
                  >
                    {tab === 'text' ? <ClipboardList aria-hidden="true" size={16} /> : tab === 'poster' ? <Image aria-hidden="true" size={16} /> : <Music aria-hidden="true" size={16} />}
                    <span className="hidden sm:inline">{label}</span>
                    <span className="sm:hidden">{label.replace(' Preview', '').replace('Song', 'Songs')}</span>
                  </button>
                ))}
              </div>
              <span className="text-balance text-[13px] leading-5 text-muted">{template.name}</span>
            </div>
            <div
              id={`panel-${previewTab}`}
              role="tabpanel"
              aria-labelledby={`tab-${previewTab}`}
              className="min-h-0 overflow-y-auto px-4 py-4 sm:px-5 lg:flex-1"
            >
              {previewTab === 'text' ? (
                <LiturgyPreview blocks={blocks} />
              ) : previewTab === 'poster' ? (
                <Suspense fallback={<p role="status" className="grid aspect-square place-items-center rounded-md bg-raised text-sm text-muted">Preparing the poster…</p>}>
                  <PosterPreview template={template} date={draft.date} values={draft.values} />
                </Suspense>
              ) : null}
              {songOpened && (
                <div hidden={previewTab !== 'song'}>
                  <Suspense fallback={<p role="status" className="grid aspect-video place-items-center rounded-md bg-raised text-sm text-muted">Preparing song preview…</p>}>
                    <SongPreview
                      templateId={draft.templateId}
                      values={draft.values}
                      date={draft.date}
                      songs={library.songs}
                      visible={active && previewTab === 'song' && (wide || mobileView === 'preview')}
                    />
                  </Suspense>
                </div>
              )}
            </div>
            <div className="space-y-4 border-t border-rule px-4 py-4 sm:px-5">
              <CompletionIndicator filled={filled} total={total} />
              <ActionButtons
                onCopy={handleCopy}
                onClearAll={() => setConfirmOpen(true)}
                remaining={total - filled}
                hasValues={hasValues && !locked}
              />
            </div>
          </div>
        </aside>
      </main>

      {/* Phone and tablet: switch between editing and previewing; Copy always in reach. */}
      <nav
        aria-label="View"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden"
      >
        <div className="mx-auto flex max-w-6xl items-center gap-2">
          <div className="flex rounded-md bg-raised p-1" role="tablist">
            {(
              [
                ['edit', 'Edit', PencilLine],
                ['preview', 'Preview', Eye],
              ] as const
            ).map(([view, label, Icon]) => (
              <button
                key={view}
                type="button"
                role="tab"
                aria-selected={mobileView === view}
                onClick={() => {
                  setMobileView(view)
                  window.scrollTo({ top: 0 })
                }}
                className={
                  'flex h-10 items-center gap-1.5 rounded px-3 text-sm font-medium transition-colors ' +
                  (mobileView === view ? 'bg-surface text-ink shadow-[0_1px_2px_rgba(0,0,0,0.06)]' : 'text-muted hover:text-ink')
                }
              >
                <Icon aria-hidden="true" className="size-4" strokeWidth={1.75} />
                {label}
              </button>
            ))}
          </div>
          <span className="ml-auto hidden text-[13px] text-muted tabular-nums min-[400px]:inline">
            {filled}/{total}
          </span>
          <button type="button" onClick={handleCopy} className={`${primaryButton} ml-auto sm:h-11 min-[400px]:ml-0`}>
            <Copy aria-hidden="true" className="size-4" strokeWidth={1.75} />
            Copy
          </button>
        </div>
      </nav>

      {rotation.available && availabilityOpen && (
        <Suspense fallback={null}>
          <AvailabilitySheet open={availabilityOpen} onClose={() => setAvailabilityOpen(false)} rotation={rotation} date={draft.date} />
        </Suspense>
      )}
      <ConfirmDialog
        open={saveOpen}
        title="Are you sure you want to save this liturgy?"
        message="Please confirm that all songs, Scripture passages, and service assignments have been finalized."
        confirmLabel="Confirm & Save"
        onConfirm={() => void handleConfirmSave()}
        onCancel={() => setSaveOpen(false)}
      >
        {saved.record && (
          <p className="mt-3 rounded-md bg-raised px-3 py-2 text-[13px] text-ink">
            A liturgy for {formatServiceDate(draft.date)} is already saved. Confirming will update it.
          </p>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={!!conflict}
        title="This liturgy changed on another device"
        message={
          conflict?.current
            ? `The liturgy for ${formatServiceDate(draft.date)} was saved on another device at ${new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit', month: 'short', day: 'numeric' }).format(new Date(conflict.current.updatedAt))}. Saving now would replace that version.`
            : 'The saved liturgy for this date changed on another device.'
        }
        confirmLabel="Replace with Mine"
        onConfirm={() => void handleConfirmSave(conflict?.current ?? null)}
        onCancel={() => setConflict(null)}
      >
        {conflict?.current && (
          <button
            type="button"
            className="mt-3 text-sm font-medium text-accent underline underline-offset-2 hover:text-ink"
            onClick={() => {
              const c = conflict.current!
              loadSaved({ date: c.date, templateId: c.templateId, values: { ...c.songs, ...c.passages, ...c.assignments } })
              setConflict(null)
              showToast('Loaded the saved version.')
            }}
          >
            Load the saved version instead
          </button>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={confirmOpen}
        title={collab ? 'Clear this shared liturgy?' : 'Clear all values?'}
        message={
          collab
            ? 'Are you sure you want to clear this shared liturgy? This will remove all current values for everyone editing this service date.'
            : 'Every song, passage and assignment will be emptied. The date and template stay as they are.'
        }
        confirmLabel={collab ? 'Clear Shared Draft' : 'Clear All'}
        onConfirm={handleClearAll}
        onCancel={() => setConfirmOpen(false)}
      />
      <ConfirmDialog
        open={!!templateChange}
        title={`Change the template${collab ? ' for everyone' : ''}?`}
        message={`${templateChange ? TEMPLATES[templateChange.id].name : ''} does not use these filled fields, so they will be left out of the liturgy: ${templateChange?.lost.join(', ') ?? ''}. Their values are kept if you switch back.`}
        confirmLabel="Change Template"
        onConfirm={() => {
          if (templateChange) setTemplate(templateChange.id)
          setTemplateChange(null)
        }}
        onCancel={() => setTemplateChange(null)}
      />
      <ConfirmDialog
        open={reopenOpen}
        title="Reopen this liturgy?"
        message="It will become editable again for everyone. The finalized record stays until you save again, and Last Sung is updated again only when you do."
        confirmLabel="Reopen to Revise"
        onConfirm={() => {
          setReopenOpen(false)
          void collab?.reopen().then((ok) => showToast(ok ? 'Liturgy reopened for revision.' : 'Could not reopen the liturgy.', ok ? 'success' : 'error'))
        }}
        onCancel={() => setReopenOpen(false)}
      />
      {collab && (
        <EditorNameDialog
          key={editorName ?? 'new'}
          open={active && entry.state === 'ready' && (!editorName || nameDialog || retired)}
          current={editorName}
          notice={retired ? `“${editorName}” is no longer in the planner list. Choose your name to continue.` : null}
          onSave={(n) => {
            setEditorName(n)
            setNameDialog(false)
          }}
          onCancel={editorName && !retired ? () => setNameDialog(false) : undefined}
        />
      )}
      {collab && active && <ArrivalToasts arrivals={collab.arrivals} onDismiss={collab.dismissArrival} />}
      <Toast message={toast?.message ?? null} tone={toast?.tone} />
    </div>
  )
}
