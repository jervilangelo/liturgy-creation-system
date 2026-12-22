import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { usePlanners } from '../../services/planners'
import { Avatar } from '../Avatar'

const SHOW_MS = 4000

/**
 * "Jervil has joined us." — brief, silent notices when another planner joins this date's live
 * session. They never take focus or block the form, and are announced politely to screen readers.
 */
export function ArrivalToasts({ arrivals, onDismiss }: { arrivals: { id: string; name: string; at: number }[]; onDismiss: (id: string) => void }) {
  const planners = usePlanners()
  return (
    <div className="arrival-stack" role="status" aria-live="polite" aria-atomic="false">
      {arrivals.slice(-3).map((a) => (
        <Toast key={a.id} id={a.id} name={a.name} at={a.at} picture={planners.picture(a.name)} onDismiss={onDismiss} />
      ))}
    </div>
  )
}

function Toast({ id, name, at, picture, onDismiss }: { id: string; name: string; at: number; picture: string | null; onDismiss: (id: string) => void }) {
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    const out = window.setTimeout(() => setLeaving(true), SHOW_MS)
    const gone = window.setTimeout(() => onDismiss(id), SHOW_MS + 220)
    return () => {
      window.clearTimeout(out)
      window.clearTimeout(gone)
    }
  }, [id, onDismiss])
  const time = new Date(at).toLocaleTimeString('en-PH', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' })
  return (
    <div className={'arrival-toast' + (leaving ? ' is-leaving' : '')}>
      <span className="arrival-avatar">
        <Avatar name={name} src={picture} size={34} />
        <span className="arrival-dot" aria-hidden="true" />
      </span>
      <p className="arrival-text">
        <strong>{name} has joined us.</strong>
        <span>Planning this date · {time}</span>
      </p>
      <button type="button" className="arrival-close" aria-label={`Dismiss the notice about ${name}`} onClick={() => onDismiss(id)}>
        <X size={14} strokeWidth={2} aria-hidden="true" />
      </button>
    </div>
  )
}
