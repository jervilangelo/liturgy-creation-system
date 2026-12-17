import { CalendarDays, RefreshCw } from 'lucide-react'
import type { Rotation } from '../../hooks/useRotation'
import './rotation.css'
import type { FieldValues } from '../../types/liturgy'
import { ROLES, type Role } from '../../utils/rotation'

/** Beside "Service assignments": apply every suggestion, recalculate, or open Availability. */
export function RotationToolbar({
  rotation,
  values,
  locked,
  onApply,
  onOpen,
}: {
  rotation: Rotation
  values: FieldValues
  locked: boolean
  onApply: (role: Role, member: string) => void
  onOpen: () => void
}) {
  const pending = ROLES.filter((r) => {
    const s = rotation.suggestions?.[r]
    return s?.status === 'ok' && s.member !== (values[r] ?? '')
  })
  return (
    <div className="rotation-toolbar">
      {rotation.enabled && !locked && pending.length > 1 && (
        <button type="button" onClick={() => pending.forEach((r) => onApply(r, rotation.suggestions![r].member!))}>
          Apply All Suggestions
        </button>
      )}
      {rotation.enabled && (
        <button type="button" aria-label="Refresh suggestions" title="Refresh suggestions" onClick={rotation.refresh} disabled={rotation.loading}>
          <RefreshCw aria-hidden="true" className={rotation.loading ? 'animate-spin' : ''} />
        </button>
      )}
      <button type="button" onClick={onOpen} aria-haspopup="dialog">
        <CalendarDays aria-hidden="true" />
        Availability
      </button>
    </div>
  )
}
