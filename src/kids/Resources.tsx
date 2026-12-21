import { BookOpen, ExternalLink, FileText, Folder, Link2, Music2, Presentation, Sheet } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { Link, LinkKind, ScheduleRow } from '../../shared/kids'
import { lessonLinks } from './model'

const ICON: Record<LinkKind, typeof FileText> = { doc: FileText, pdf: FileText, slides: Presentation, sheet: Sheet, drive: Folder, spotify: Music2, link: Link2 }

export function LinkItem({ link, prefix }: { link: Link; prefix?: string }) {
  const Icon = ICON[link.kind]
  return (
    <a className="kids-link" href={link.url} target="_blank" rel="noopener noreferrer">
      <Icon size={16} aria-hidden="true" />
      <span>
        {prefix && <small>{prefix}</small>}
        {link.label}
      </span>
      <ExternalLink size={13} aria-hidden="true" className="kids-link-out" />
    </a>
  )
}

/** A compact popover of one lesson's links. */
export function ResourceButton({ row }: { row: ScheduleRow }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const id = useId()
  const links = lessonLinks(row)
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])
  if (row.kind !== 'lesson') return null
  return (
    <div className="kids-pop-anchor" ref={ref}>
      <button
        type="button"
        className="kids-action"
        aria-expanded={open}
        aria-controls={id}
        disabled={!links.length}
        title={links.length ? undefined : 'No resources in the sheet yet'}
        onClick={() => setOpen((o) => !o)}
      >
        <BookOpen size={16} aria-hidden="true" />
        <span className="kids-action-label">Resources{links.length ? ` (${links.length})` : ''}</span>
      </button>
      {open && (
        <div className="kids-popover" id={id} role="dialog" aria-label={`Lesson ${row.lesson} resources`}>
          <p className="kids-popover-title">Lesson {row.lesson}</p>
          {links.map(({ link, prefix }) => (
            <LinkItem key={link.url} link={link} prefix={prefix} />
          ))}
          {row.planText && !row.plan.length && <p className="kids-muted">Lesson plan: {row.planText} (no link)</p>}
        </div>
      )}
    </div>
  )
}
