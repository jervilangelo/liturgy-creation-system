import { Copy, Eye, PencilLine } from 'lucide-react'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { ActionButtons, primaryButton } from './components/ActionButtons'
import { CompletionIndicator } from './components/CompletionIndicator'
import { ConfirmDialog } from './components/ConfirmDialog'
import { Header } from './components/Header'
import { LiturgyForm } from './components/LiturgyForm'
import { LiturgyPreview } from './components/LiturgyPreview'
import { SaveLiturgy } from './components/SaveLiturgy'
import { ServiceSettings } from './components/ServiceSettings'
import { Toast } from './components/Toast'
import { TEMPLATES } from './config/templates'
import { useLiturgyDraft } from './hooks/useLiturgyDraft'
import { useSavedLiturgy } from './hooks/useSavedLiturgy'
import { useSongLibrary } from './hooks/useSongLibrary'
import { LiturgyConflictError, type SavedLiturgy } from './services/liturgyRepository'
import { copyText } from './utils/clipboard'
import { formatServiceDate } from './utils/dateUtils'
import { completion, formatLiturgy, renderLiturgy } from './utils/formatLiturgy'
import { buildSavedLiturgy, missingFields } from './utils/saveLiturgy'

type MobileView = 'edit' | 'preview'
type PreviewTab = 'text' | 'poster'

// The poster (renderer, Lora font, 3000 px background) loads only when its tab is opened.
const PosterPreview = lazy(() => import('./components/PosterPreview'))

export default function App({ onSignOut }: { onSignOut?: () => void }) {
  const { draft, setDate, setTemplate, setValue, clearValue, clearAll, loadSaved } = useLiturgyDraft()
  const [conflict, setConflict] = useState<{ current: SavedLiturgy | null } | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [mobileView, setMobileView] = useState<MobileView>('edit')
  const [previewTab, setPreviewTab] = useState<PreviewTab>('text')
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null)
  const toastTimer = useRef<number | undefined>(undefined)
  const library = useSongLibrary()
  const saved = useSavedLiturgy(draft.date)
  const [saveOpen, setSaveOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [showErrors, setShowErrors] = useState(false)

  const template = TEMPLATES[draft.templateId]
  const blocks = useMemo(() => renderLiturgy(template, draft.date, draft.values), [template, draft.date, draft.values])
  const { filled, total } = completion(template, draft.values)
  const hasValues = Object.values(draft.values).some((v) => v && v.trim() !== '')
  const text = useMemo(() => formatLiturgy(template, draft.date, draft.values), [template, draft.date, draft.values])
  const isKnownSong = library.songs.length > 0 ? (title: string) => !!library.find(title) : null
  const missing = missingFields(template, draft.values, isKnownSong)
  const invalid = new Set(showErrors ? missing : [])
  const dirty = !!saved.record && (saved.record.text !== text || saved.record.templateId !== template.id)

  useEffect(() => () => window.clearTimeout(toastTimer.current), [])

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

  const handleSaveClick = () => {
    if (missing.length > 0) {
      setShowErrors(true)
      setMobileView('edit')
      showToast(`Complete the ${missing.length === 1 ? 'highlighted field' : `${missing.length} highlighted fields`} before saving.`, 'error', 3500)
      document.getElementById(`field-${missing[0]}`)?.focus()
      return
    }
    setSaveOpen(true)
  }

  const handleConfirmSave = async (base: SavedLiturgy | null = saved.record) => {
    setSaveOpen(false)
    setConflict(null)
    setSaving(true)
    try {
      const record = buildSavedLiturgy(draft, template, library.songs.map((s) => s.title), base)
      const result = await saved.save(record, base?.version ?? null)
      setShowErrors(false)
      showToast(
        result.sync.status === 'synced' ? 'Liturgy saved successfully.' : 'Liturgy saved. Google Sheets synchronization pending.',
        result.sync.status === 'synced' ? 'success' : 'error',
        3500,
      )
    } catch (e) {
      if (e instanceof LiturgyConflictError) setConflict({ current: e.current })
      else showToast('Could not save the liturgy. Check the connection and try again. Nothing was sent to Google Sheets.', 'error', 4500)
    } finally {
      setSaving(false)
    }
  }

  const handleRetrySync = async () => {
    const result = await saved.retrySync()
    if (result?.sync.status === 'synced') showToast('Last Sung dates updated in Google Sheets.')
  }

  const handleClearAll = () => {
    clearAll()
    setConfirmOpen(false)
  }

  return (
    <div className="min-h-dvh pb-24 lg:pb-0">
      <Header onSignOut={onSignOut} />

      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-5 sm:px-6 sm:py-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:gap-8">
        <div className={`space-y-4 ${mobileView === 'edit' ? '' : 'hidden'} lg:block`}>
          <ServiceSettings
            date={draft.date}
            templateId={draft.templateId}
            templateOverridden={draft.templateOverridden}
            onDateChange={setDate}
            onTemplateChange={setTemplate}
          />
          <LiturgyForm
            template={template}
            values={draft.values}
            library={library}
            invalid={invalid}
            onChange={setValue}
            onClear={clearValue}
            footer={
              <SaveLiturgy
                record={saved.record}
                dirty={dirty}
                missing={missing.length}
                saving={saving}
                syncing={saved.syncing}
                loading={saved.loading}
                loadError={saved.loadError}
                onSave={handleSaveClick}
                onRetrySync={handleRetrySync}
              />
            }
          />
        </div>

        <aside
          aria-labelledby="preview-heading"
          className={`${mobileView === 'preview' ? '' : 'hidden'} lg:block`}
        >
          <div className="rounded-lg border border-line bg-surface lg:sticky lg:top-6 lg:flex lg:max-h-[calc(100dvh-3rem)] lg:flex-col">
            <div className="flex items-center justify-between gap-3 border-b border-rule px-4 pt-3 pb-3 sm:px-5">
              <h2 id="preview-heading" className="sr-only">
                Preview
              </h2>
              <div className="flex rounded-md bg-raised p-1" role="tablist" aria-label="Preview type">
                {(
                  [
                    ['text', 'Text Preview'],
                    ['poster', 'Poster Preview'],
                  ] as const
                ).map(([tab, label]) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    id={`tab-${tab}`}
                    aria-selected={previewTab === tab}
                    aria-controls={`panel-${tab}`}
                    onClick={() => setPreviewTab(tab)}
                    className={
                      'h-8 rounded px-2.5 text-[13px] font-medium transition-colors ' +
                      (previewTab === tab ? 'bg-surface text-ink shadow-[0_1px_2px_rgba(0,0,0,0.06)]' : 'text-muted hover:text-ink')
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="hidden truncate text-[13px] text-muted min-[420px]:inline">{template.name}</span>
            </div>
            <div
              id={`panel-${previewTab}`}
              role="tabpanel"
              aria-labelledby={`tab-${previewTab}`}
              className="min-h-0 overflow-y-auto px-4 py-4 sm:px-5 lg:flex-1"
            >
              {previewTab === 'text' ? (
                <LiturgyPreview blocks={blocks} />
              ) : (
                <Suspense fallback={<p className="text-sm text-muted">Preparing the poster…</p>}>
                  <PosterPreview template={template} date={draft.date} values={draft.values} />
                </Suspense>
              )}
            </div>
            <div className="space-y-4 border-t border-rule px-4 py-4 sm:px-5">
              <CompletionIndicator filled={filled} total={total} />
              <ActionButtons
                onCopy={handleCopy}
                onClearAll={() => setConfirmOpen(true)}
                remaining={total - filled}
                hasValues={hasValues}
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
                  'flex h-9 items-center gap-1.5 rounded px-3 text-sm font-medium transition-colors ' +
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
        title="Clear all values?"
        message="Every song, passage and assignment will be emptied. The date and template stay as they are."
        confirmLabel="Clear All"
        onConfirm={handleClearAll}
        onCancel={() => setConfirmOpen(false)}
      />
      <Toast message={toast?.message ?? null} tone={toast?.tone} />
    </div>
  )
}
