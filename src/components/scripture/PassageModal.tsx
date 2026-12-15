import '../../poster/fonts.css'
import { Check, Copy, RefreshCw, X } from 'lucide-react'
import { Fragment, useCallback, useEffect, useId, useRef, useState } from 'react'
import { ESV_COPYRIGHT, verseLabels, type Passage } from '../../../shared/scripture'
import { fetchPassage } from '../../services/scripture'
import { copyText } from '../../utils/clipboard'
import { primaryButton, secondaryButton } from '../ActionButtons'

interface Props {
  reference: string
  onClose: () => void
}

type State = { status: 'loading' } | { status: 'ready'; passage: Passage } | { status: 'error'; message: string }

/** Verse markers "[16]" become small superscript numbers; the words are untouched. */
function Verses({ line, labels }: { line: string; labels: string[] }) {
  return (
    <>
      {line.split(/(\[\d+\])/).map((part, i) => {
        const n = /^\[(\d+)\]$/.exec(part)?.[1]
        return n ? (
          <sup key={i} className="mr-0.5 align-[0.45em] font-sans text-[0.62em] font-semibold text-faint">
            {labels.shift() ?? n}
          </sup>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        )
      })}
    </>
  )
}

/**
 * Renders ESV plain text with its own layout: headings (unindented lines without verses),
 * indented paragraphs and poetry lines, blank lines between paragraphs.
 */
function PassageText({ text, canonical }: { text: string; canonical: string }) {
  const labels = verseLabels(text, canonical)
  return (
    <div className="font-['Lora',Georgia,serif] text-[17px] leading-[1.75] text-ink">
      {text.split('\n').map((line, i) => {
        if (!line.trim()) return <div key={i} className="h-3" aria-hidden="true" />
        const isHeading = /^\S/.test(line) && !/\[\d+\]/.test(line) && !/\(ESV\)\s*$/.test(line)
        if (isHeading) {
          return (
            <h3 key={i} className="mt-2 mb-1 font-sans text-[14px] font-semibold leading-snug text-ink">
              {line.trim()}
            </h3>
          )
        }
        return (
          <p key={i} className="whitespace-pre-wrap">
            <Verses line={line} labels={labels} />
          </p>
        )
      })}
    </div>
  )
}

export default function PassageModal({ reference, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [state, setState] = useState<State>({ status: 'loading' })
  const [copied, setCopied] = useState(false)

  const load = useCallback(() => {
    setState({ status: 'loading' })
    fetchPassage(reference)
      .then((passage) => setState({ status: 'ready', passage }))
      .catch((e: Error) => setState({ status: 'error', message: e.message }))
  }, [reference])

  useEffect(() => {
    ref.current?.showModal()
    const t = window.setTimeout(load, 0)
    return () => window.clearTimeout(t)
  }, [load])

  const copy = async () => {
    if (state.status !== 'ready') return
    await copyText(`${state.passage.canonical}\n\n${state.passage.text}`)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }

  const title = state.status === 'ready' ? state.passage.canonical : reference.trim()

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto hidden max-h-[min(85dvh,52rem)] w-[calc(100%-2rem)] max-w-2xl flex-col rounded-lg open:flex bg-surface p-0 text-ink shadow-[0_12px_32px_rgba(0,0,0,0.14)] backdrop:bg-black/30"
    >
      <header className="flex items-start justify-between gap-4 border-b border-rule px-5 pt-5 pb-4 sm:px-6">
        <div className="min-w-0">
          <h2 id={titleId} className="font-['Lora',Georgia,serif] text-xl font-semibold leading-tight">
            {title}
          </h2>
          <p className="mt-1 text-[13px] text-muted">English Standard Version (ESV)</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="-mr-2 flex size-9 shrink-0 items-center justify-center rounded-md text-faint transition-colors hover:bg-raised hover:text-ink"
        >
          <X className="size-5" strokeWidth={1.75} />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6" aria-live="polite" aria-busy={state.status === 'loading'}>
        {state.status === 'loading' && (
          <p className="flex items-center gap-2 text-sm text-muted">
            <RefreshCw aria-hidden="true" className="size-4 animate-spin" strokeWidth={2} />
            Loading {reference.trim()}…
          </p>
        )}
        {state.status === 'error' && (
          <div role="alert" className="rounded-md border border-notice-line bg-notice-bg px-3 py-3 text-sm text-notice-ink">
            <p>{state.message}</p>
            <button type="button" onClick={load} className="mt-2 font-medium underline underline-offset-2 hover:text-ink">
              Try again
            </button>
          </div>
        )}
        {state.status === 'ready' && (
          <>
            {state.passage.limited && (
              <p className="mb-4 rounded-md border border-notice-line bg-notice-bg px-3 py-2 text-[13px] text-notice-ink">
                The ESV service returned {state.passage.canonical}. It limits each request to 500 verses or half a book;
                open a smaller range to read the rest.
              </p>
            )}
            <PassageText text={state.passage.text} canonical={state.passage.canonical} />
            <p className="mt-6 border-t border-rule pt-4 text-[12px] leading-relaxed text-muted">{ESV_COPYRIGHT}</p>
          </>
        )}
      </div>

      <footer className="border-t border-rule px-5 py-4 sm:px-6">
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[12px] text-muted">
            ESV® Bible, © 2001 Crossway. Used by permission.{' '}
            <a href="https://www.esv.org" target="_blank" rel="noopener noreferrer" className="font-medium text-accent underline-offset-2 hover:underline">
              www.esv.org
            </a>
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <button type="button" onClick={copy} disabled={state.status !== 'ready'} className={secondaryButton}>
            {copied ? <Check aria-hidden="true" className="size-4" strokeWidth={2} /> : <Copy aria-hidden="true" className="size-4" strokeWidth={1.75} />}
            {copied ? 'Copied' : 'Copy Passage'}
          </button>
          <button type="button" onClick={onClose} className={primaryButton} autoFocus>
            Close
          </button>
          </div>
        </div>
      </footer>
    </dialog>
  )
}
