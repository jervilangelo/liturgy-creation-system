import { CopyMOM } from './CopyMOM'
import { MeetingMinutes } from './MeetingMinutes'
import { dateProblem, parseMOM, type Minutes } from '../../utils/parseMOM'
import { htmlToMinutes } from '../../utils/momPaste'
import { Upload } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import type { ServiceReview } from '../../types/serviceReview'
import { formatServiceDate } from '../../utils/dateUtils'
import { secondaryButton } from '../ActionButtons'
import { ConfirmDialog } from '../ConfirmDialog'
import { AttendeesInput } from './AttendeesInput'

const input =
  'h-11 min-w-0 w-full rounded-md border bg-surface px-1.5 sm:px-3 text-[15px] focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 sm:h-10 sm:text-sm'

interface Props {
  review: ServiceReview
  onChange: (r: ServiceReview) => void
  mom: Minutes
  busy: boolean
  missing: string[]
}

export function MeetingMinutesEditor({ review, onChange, missing, mom, busy }: Props) {
  const [preview, setPreview] = useState(false)
  const [pasted, setPasted] = useState<number | null>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = area.current
    if (!el || CSS.supports('field-sizing', 'content')) return
    const resize = () => {
      el.style.height = 'auto'
      el.style.height = (el.scrollHeight + 2) + 'px'
    }
    resize()
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [review.content, preview])

  const fileInput = useRef<HTMLInputElement>(null)
  const [replacement, setReplacement] = useState<string | null>(null)
  const [fileError, setFileError] = useState('')
  const [reading, setReading] = useState(false)
  const set = (change: Partial<ServiceReview>) => onChange({ ...review, ...change })

  const importFile = async (file: File) => {
    setFileError('')
    if (!/\.txt$/i.test(file.name) || (file.type && file.type !== 'text/plain')) {
      setFileError('Choose a plain-text .txt file.')
      return
    }
    setReading(true)
    try {
      const content = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
      if (!fileInput.current) return
      if (content.includes('\0')) throw new Error()
      if (!content.trim()) setFileError('This file contains no text.')
      else if (review.content.length) setReplacement(content)
      else set({ content })
    } catch {
      setFileError('Could not read this file. Save it as UTF-8 plain text and try again.')
    } finally {
      setReading(false)
    }
  }

  return (
    <fieldset disabled={busy || reading} className="min-w-0">
      <fieldset>
        <legend className="text-sm font-semibold">Meeting</legend>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-4">
          <div className="max-sm:col-span-2 max-sm:flex max-sm:items-baseline max-sm:gap-2">
            <p className="mb-1.5 text-sm font-medium">Service date</p>
            <p className="flex items-center text-sm text-muted sm:h-10 sm:text-sm">{formatServiceDate(review.serviceDate)}</p>
          </div>
          <div>
            <label htmlFor="review-meeting-date" className="mb-1.5 block text-sm font-medium">
              Meeting date
            </label>
            <input
              id="review-meeting-date"
              type="date"
              value={review.meetingDate}
              onChange={(e) => set({ meetingDate: e.target.value })}
              className={`${input} ${missing.includes('meeting date') ? 'border-danger' : 'border-control'}`}
            />
          </div>
          <div>
            <label htmlFor="review-meeting-time" className="mb-1.5 block text-sm font-medium">
              Meeting time
            </label>
            <input
              id="review-meeting-time"
              type="time"
              value={review.meetingTime}
              onChange={(e) => set({ meetingTime: e.target.value })}
              className={`${input} ${missing.includes('meeting time') ? 'border-danger' : 'border-control'}`}
            />
          </div>
        </div>
        {!mom.attendees.length ? <>
        <label htmlFor="review-attendees" className="mt-3 mb-1.5 block text-sm font-medium">
          Attendees
        </label>
        <AttendeesInput value={review.attendees} onChange={(attendees) => set({ attendees })} invalid={missing.includes('at least one attendee')} />
        </> : <p className="mt-3 text-sm text-muted">Attendees from text · {mom.attendees.join(', ')}</p>}
      </fieldset>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-4">
        <input
          ref={fileInput}
          hidden
          type="file"
          accept=".txt,text/plain"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void importFile(file)
          }}
        />
        <button type="button" className={secondaryButton + ' max-sm:px-2'} onClick={() => fileInput.current?.click()}>
          <Upload aria-hidden="true" className="size-4" />
          {reading ? 'Reading…' : 'Upload Text File'}
        </button>
        <CopyMOM review={review} />
      </div>
      {fileError && <p role="alert" className="mt-2 text-sm text-danger">{fileError}</p>}
      {dateProblem(mom, review.serviceDate) && <p role="alert" className="my-3 text-sm text-danger">
        Service Date “{mom.dateText}” does not match {formatServiceDate(review.serviceDate)}. Correct the date in Raw Text before saving.
      </p>}
      <div className="my-3 flex rounded-md bg-raised p-1">
        {['Raw Text', 'Formatted Preview'].map((label,i) => <button key={label} type="button" aria-pressed={preview === !!i}
          className="min-h-11 flex-1 rounded text-sm font-medium aria-pressed:bg-surface" onClick={() => setPreview(!!i)}>{label}</button>)}
      </div>
      {preview ? <MeetingMinutes review={review} onEdit={(content) => set({ content })} /> : <textarea
        ref={area}
        aria-label="Meeting minutes"
        aria-invalid={missing.includes('meeting minutes') && !review.content.trim()}
        placeholder="Type or paste your meeting minutes here, or upload a .txt file."
        className="mt-3 block min-h-[45dvh] w-full resize-none rounded-md border border-control p-3 text-base leading-7 whitespace-pre-wrap wrap-anywhere placeholder:text-faint focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 aria-invalid:border-danger sm:p-4 [field-sizing:content]"
        rows={16}
        value={review.content}
        onChange={(e) => set({ content: e.target.value })}
        onPaste={(e) => {
          const plain = e.clipboardData.getData('text/plain')
          const html = e.clipboardData.getData('text/html')
          const structured = html ? htmlToMinutes(html) : null
          // Use the rich-text structure only if it kept every word of the plain text.
          const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
          const kept = structured !== null && words(plain).every((w, _, all) => words(structured).filter((x) => x === w).length >= all.filter((x) => x === w).length)
          const text = kept ? structured! : plain
          const el = e.currentTarget
          const whole = el.selectionStart === 0 && el.selectionEnd === el.value.length
          // Inserted here (not by the browser), so switching to the preview can't drop the paste.
          e.preventDefault()
          // insertText keeps Undo working; the fallback sets the value directly.
          if (!document.execCommand('insertText', false, text)) set({ content: el.value.slice(0, el.selectionStart) + text + el.value.slice(el.selectionEnd) })
          // A full paste is organized straight away: show the sections to review before saving.
          if ((whole || !el.value.trim()) && parseMOM(text).sections.length) {
            setPasted(parseMOM(text).sections.length)
            setPreview(true)
          }
        }}
      />}
      {pasted !== null && preview && (
        <p role="status" className="mt-2 text-sm text-muted">
          Organized into {pasted} {pasted === 1 ? 'section' : 'sections'}. Review them below, correct any heading, then save.
        </p>
      )}
      {missing.includes('meeting minutes') && !review.content.trim() && (
        <p className="mt-2 text-sm text-danger">Add meeting minutes before finalizing.</p>
      )}
      <ConfirmDialog
        open={replacement !== null}
        title="Replace the current minutes?"
        message="The file will replace the text in the editor. Attendees listed in the file will be used."
        confirmLabel="Replace Text"
        onCancel={() => setReplacement(null)}
        onConfirm={() => {
          if (replacement !== null) set({ content: replacement })
          setReplacement(null)
        }}
      />
    </fieldset>
  )
}
