import { CalendarX2, Sparkles, TriangleAlert } from 'lucide-react'
import type { Recommendation } from '../../utils/rotation'

interface Props {
  suggestion: Recommendation | null | undefined
  conflict: Recommendation | undefined
  value: string
  loading: boolean
  /** Finalized: changes go through Reopen, so nothing is applied from here. */
  locked: boolean
  onApply: (member: string) => void
  onReview: () => void
}

/** The suggestion or availability conflict under Service Leader or Scripture / Creed Reader. */
export function RotationHint({ suggestion, conflict, value, loading, locked, onApply, onReview }: Props) {
  if (loading)
    return (
      <div className="rotation-hint" role="status">
        <span className="skeleton-bar rotation-hint-skeleton" aria-hidden="true" />
        <span className="sr-only">Calculating a suggestion…</span>
      </div>
    )
  if (conflict)
    return (
      <div className="rotation-hint rotation-conflict" role="alert">
        <TriangleAlert aria-hidden="true" />
        <div>
          <p>
            <strong>{value}</strong> is unavailable on this date.{' '}
            {locked ? 'This liturgy is finalized; reopen it to change the assignment.' : 'Choose someone else before finalizing.'}
          </p>
          {conflict.member ? (
            <p className="rotation-replace">
              Available: {conflict.member}
              {!locked && (
                <button type="button" onClick={() => onApply(conflict.member!)}>
                  Use instead
                </button>
              )}
            </p>
          ) : (
            <p className="rotation-replace">
              No available members for this date.{' '}
              <button type="button" onClick={onReview}>
                Review availability
              </button>
            </p>
          )}
        </div>
      </div>
    )
  if (!suggestion || suggestion.status === 'inactive' || suggestion.status === 'not-applicable') return null
  if (suggestion.status === 'none')
    return (
      <div className="rotation-hint">
        <CalendarX2 aria-hidden="true" />
        <p>
          No available members for this date.{' '}
          <button type="button" onClick={onReview}>
            Review availability
          </button>
        </p>
      </div>
    )
  if (suggestion.member === value) return null
  return (
    <div className={'rotation-hint' + (value ? ' is-quiet' : '')}>
      <Sparkles aria-hidden="true" />
      <div>
        <p>
          Suggested: <strong>{suggestion.member}</strong>
          {!locked && (
            <button type="button" onClick={() => onApply(suggestion.member!)}>
              Apply
            </button>
          )}
        </p>
        <p className="rotation-why">
          {suggestion.reasons.join(' · ')}
          {suggestion.limitedHistory && ' · Based on available records'}
        </p>
      </div>
    </div>
  )
}
