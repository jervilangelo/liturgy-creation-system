import { Copy, RotateCcw } from 'lucide-react'

interface Props {
  onCopy: () => void
  onClearAll: () => void
  /** Number of applicable fields still empty. */
  remaining: number
  hasValues: boolean
}

export const primaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-md bg-ink px-4 text-sm font-medium text-white sm:h-10 ' +
  'transition-[background-color,transform] hover:bg-black active:scale-[0.98]'

export const secondaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-md border border-control bg-surface px-4 text-sm sm:h-10 ' +
  'font-medium text-ink transition-[background-color,border-color,transform] hover:border-faint hover:bg-raised ' +
  'active:scale-[0.98] disabled:cursor-not-allowed disabled:text-faint disabled:hover:bg-surface'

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
