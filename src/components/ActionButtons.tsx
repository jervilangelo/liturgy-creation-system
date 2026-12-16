import { Copy, RotateCcw } from 'lucide-react'

interface Props {
  onCopy: () => void
  onClearAll: () => void
  /** Number of applicable fields still empty. */
  remaining: number
  hasValues: boolean
}

export const primaryButton =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-on-primary sm:min-h-10 ' +
  'enabled:hover:bg-primary-hover disabled:cursor-not-allowed'

export const secondaryButton =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-control bg-surface px-4 text-sm sm:min-h-10 ' +
  'font-medium text-ink enabled:hover:border-faint enabled:hover:bg-raised ' +
  'disabled:cursor-not-allowed disabled:text-faint disabled:hover:bg-surface'

export function ActionButtons({ onCopy, onClearAll, remaining, hasValues }: Props) {
  return (
    <div>
      <div className="flex gap-2">
        <button type="button" onClick={onCopy} className={`${primaryButton} flex-1`}>
          <Copy aria-hidden="true" className="size-4" strokeWidth={1.75} />
          Copy Liturgy
        </button>
        <button
          type="button"
          onClick={onClearAll}
          disabled={!hasValues}
          title={hasValues ? undefined : 'Nothing to clear'}
          className={secondaryButton}
        >
          <RotateCcw aria-hidden="true" className="size-4" strokeWidth={1.75} />
          Clear All
        </button>
      </div>
      {remaining > 0 && (
        <p className="mt-2 text-[13px] text-muted">
          {remaining === 1 ? '1 field is' : `${remaining} fields are`} still empty. You can copy anyway.
        </p>
      )}
    </div>
  )
}
