import { Check, CircleAlert } from 'lucide-react'

interface Props {
  message: string | null
  tone?: 'success' | 'error'
}

/** A small status message; always mounted so screen readers announce changes. */
export function Toast({ message, tone = 'success' }: Props) {
  const Icon = tone === 'error' ? CircleAlert : Check
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-24 z-30 flex justify-center px-4 lg:bottom-6"
    >
      {message && (
        <p className="flex max-w-lg items-center gap-2 rounded-md bg-primary px-3.5 py-2.5 text-sm text-on-primary shadow-[0_6px_20px_rgba(0,0,0,0.16)] motion-safe:animate-[toast-in_180ms_ease-out]">
          <Icon aria-hidden="true" className="size-4 shrink-0" strokeWidth={2} />
          {message}
        </p>
      )}
    </div>
  )
}
