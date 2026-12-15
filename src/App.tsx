import { Copy, Eye, PencilLine } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ActionButtons, primaryButton } from './components/ActionButtons'
import { CompletionIndicator } from './components/CompletionIndicator'
import { ConfirmDialog } from './components/ConfirmDialog'
import { Header } from './components/Header'
import { LiturgyForm } from './components/LiturgyForm'
import { LiturgyPreview } from './components/LiturgyPreview'
import { ServiceSettings } from './components/ServiceSettings'
import { Toast } from './components/Toast'
import { TEMPLATES } from './config/templates'
import { useLiturgyDraft } from './hooks/useLiturgyDraft'
import { copyText } from './utils/clipboard'
import { completion, formatLiturgy, renderLiturgy } from './utils/formatLiturgy'

type MobileView = 'edit' | 'preview'

export default function App() {
  const { draft, setDate, setTemplate, setValue, clearValue, clearAll } = useLiturgyDraft()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [mobileView, setMobileView] = useState<MobileView>('edit')
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null)
  const toastTimer = useRef<number | undefined>(undefined)

  const template = TEMPLATES[draft.templateId]
  const blocks = useMemo(() => renderLiturgy(template, draft.date, draft.values), [template, draft.date, draft.values])
  const { filled, total } = completion(template, draft.values)
  const hasValues = Object.values(draft.values).some((v) => v && v.trim() !== '')

  useEffect(() => () => window.clearTimeout(toastTimer.current), [])

  const showToast = (message: string, tone: 'success' | 'error' = 'success') => {
    window.clearTimeout(toastTimer.current)
    setToast({ message, tone })
    toastTimer.current = window.setTimeout(() => setToast(null), 2600)
  }

  const handleCopy = async () => {
    try {
      await copyText(formatLiturgy(template, draft.date, draft.values))
      showToast('Liturgy copied to clipboard.')
    } catch {
      showToast('Could not copy. Select the preview text and copy it manually.', 'error')
    }
  }

  const handleClearAll = () => {
    clearAll()
    setConfirmOpen(false)
  }

  return (
    <div className="min-h-dvh pb-24 lg:pb-0">
      <Header />

      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-5 sm:px-6 sm:py-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:gap-8">
        <div className={`space-y-4 ${mobileView === 'edit' ? '' : 'hidden'} lg:block`}>
          <ServiceSettings
            date={draft.date}
            templateId={draft.templateId}
            templateOverridden={draft.templateOverridden}
            onDateChange={setDate}
            onTemplateChange={setTemplate}
          />
          <LiturgyForm template={template} values={draft.values} onChange={setValue} onClear={clearValue} />
        </div>

        <aside
          aria-labelledby="preview-heading"
          className={`${mobileView === 'preview' ? '' : 'hidden'} lg:block`}
        >
          <div className="rounded-lg border border-line bg-surface lg:sticky lg:top-6 lg:flex lg:max-h-[calc(100dvh-3rem)] lg:flex-col">
            <div className="flex items-baseline justify-between gap-3 border-b border-rule px-4 pt-4 pb-3 sm:px-5">
              <h2 id="preview-heading" className="text-base font-semibold">
                Preview
              </h2>
              <span className="truncate text-[13px] text-muted">{template.name}</span>
            </div>
            <div className="min-h-0 overflow-y-auto px-4 py-4 sm:px-5 lg:flex-1">
              <LiturgyPreview blocks={blocks} />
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
          <button type="button" onClick={handleCopy} className={`${primaryButton} ml-auto min-[400px]:ml-0`}>
            <Copy aria-hidden="true" className="size-4" strokeWidth={1.75} />
            Copy
          </button>
        </div>
      </nav>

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
