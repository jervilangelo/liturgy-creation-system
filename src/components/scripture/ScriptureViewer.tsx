import { navigate } from '../../lib/router'
import { BookOpen } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { cleanReference } from '../../../shared/scripture'
import { scriptureAvailable } from '../../services/scripture'

// The reading modal (and the Lora font) loads only when a passage is first opened.
const PassageModal = lazy(() => import('./PassageModal'))

interface Props {
  /** The reference as typed, e.g. "Hebrews 7". Read when the button is pressed. */
  reference: string
  /** Names the field for screen readers, e.g. "Sermon". */
  context?: string
}

/**
 * A "View passage" button that opens the ESV text of `reference` in a reading modal.
 * Reusable anywhere a Scripture reference is shown (planning form, future Service Review).
 */
export function ScriptureViewer({ reference, context }: Props) {
  const [open, setOpen] = useState<string | null>(null)
  if (!scriptureAvailable || !cleanReference(reference)) return null

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(reference)}
        aria-label={`View passage${context ? ` for ${context}` : ''}: ${reference.trim()}`}
        title="Read this passage (ESV)"
        className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[13px] font-medium text-accent transition-colors hover:bg-raised hover:text-ink"
      >
        <BookOpen aria-hidden="true" className="size-3.5" strokeWidth={2} />
        View passage
      </button>
      <button type="button" title="Open in Study Area" aria-label={'Open in Study Area: ' + reference}
        className="min-h-9 rounded px-1 text-[13px] font-medium text-accent hover:bg-raised"
        onClick={() => navigate('study', '?passage=' + encodeURIComponent(reference) + (context ? '&context=' + encodeURIComponent(context) : ''))}>Study</button>
      {open !== null && (
        <Suspense fallback={null}>
          <PassageModal reference={open} onClose={() => setOpen(null)} />
        </Suspense>
      )}
    </>
  )
}
