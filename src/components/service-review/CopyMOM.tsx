import { Copy } from 'lucide-react'
import { useRef, useState } from 'react'
import type { ServiceReview } from '../../types/serviceReview'
import { copyText } from '../../utils/clipboard'
import { formatMOM } from '../../utils/parseMOM'
import { secondaryButton } from '../ActionButtons'

export function CopyMOM({ review }: { review: ServiceReview }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [message, setMessage] = useState('')
  const copy = async (original: boolean) => {
    try {
      await copyText(original ? review.content : formatMOM(review))
      dialog.current?.close()
      setMessage('Meeting minutes copied to clipboard.')
      window.setTimeout(() => setMessage(''), 2500)
    } catch {
      dialog.current?.close()
      setMessage('Could not copy. Select the text manually.')
    }
  }
  return <>
    <button type="button" className={secondaryButton + ' whitespace-nowrap max-sm:px-2'} disabled={!review.content.trim()} onClick={() => dialog.current?.showModal()}>
      <Copy aria-hidden="true" className="size-4" />Copy MOM
    </button>
    <dialog ref={dialog} aria-label="Copy MOM" className="m-auto w-80 rounded-lg bg-surface p-5 backdrop:bg-black/30">
      <div className="grid gap-2">
        <button className={secondaryButton} onClick={() => void copy(false)}>Copy Formatted MOM</button>
        <button className={secondaryButton} onClick={() => void copy(true)}>Copy Original Text</button>
        <button className="min-h-10 text-sm" onClick={() => dialog.current?.close()}>Cancel</button>
      </div>
    </dialog>
    {message && <span role="status" className="pointer-events-none fixed inset-x-4 bottom-6 z-50 mx-auto w-fit rounded-md bg-primary px-4 py-2 text-sm text-on-primary">{message}</span>}
  </>
}
