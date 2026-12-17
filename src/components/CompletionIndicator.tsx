interface Props {
  filled: number
  total: number
}

export function CompletionIndicator({ filled, total }: Props) {
  const pct = total === 0 ? 0 : Math.round((filled / total) * 100)
  return (
    <div className="min-w-0">
      <p className="text-[13px] text-muted tabular-nums" aria-live="polite">
        <span aria-hidden="true" className="float-right font-semibold text-ink">{pct}%</span>
        <span className="font-medium text-ink">{filled}</span> of {total} fields completed
      </p>
      <div
        className="mt-2 h-2 w-full overflow-hidden rounded-full bg-raised"
        role="progressbar"
        aria-label="Fields completed"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={filled}
      >
        <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}
