import { UserRound } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { initials } from '../collab/identity'
import './avatar.css'

/**
 * One circular avatar for every planner picture in the workspace and the Admin Console. Any
 * uploaded shape (square, landscape, portrait, transparent) is cropped into the circle with
 * object-fit: cover; without a picture, or when it fails to load, the initials show instead.
 */
export function Avatar({ name, src, size = 28, className = '', title, generic = false }: {
  name: string
  src?: string | null
  size?: number
  className?: string
  title?: string
  /** A person icon instead of initials (the "Other" choice). */
  generic?: boolean
}) {
  const [failed, setFailed] = useState<string | null>(null)
  const showImage = !!src && failed !== src
  return (
    <span className={'avatar ' + className} style={{ '--avatar-size': `${size}px` } as CSSProperties} title={title} aria-hidden="true">
      {showImage ? (
        <img src={src} alt="" draggable={false} loading="lazy" decoding="async" onError={() => setFailed(src)} />
      ) : generic ? (
        <UserRound size={Math.round(size * 0.55)} strokeWidth={1.75} />
      ) : (
        <span className="avatar-initials">{initials(name)}</span>
      )}
    </span>
  )
}
