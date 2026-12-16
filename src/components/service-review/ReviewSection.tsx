import { ArrowDown, ArrowUp, ChevronDown, Plus, Trash2, X } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import type { ReviewSection as Section } from '../../types/serviceReview'
import { move, newItem } from '../../utils/serviceReview'

/** A textarea that grows with its content, so long feedback is read in full while editing. */
function AutoTextarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [props.value])
  return <textarea ref={ref} rows={1} {...props} />
}

const iconButton =
  'flex size-10 sm:size-8 shrink-0 items-center justify-center rounded text-faint transition-colors hover:bg-raised hover:text-ink disabled:pointer-events-none disabled:opacity-30'

interface Props {
  section: Section
  index: number
  count: number
  onChange: (s: Section) => void
  onMove: (delta: number) => void
  onRemove: () => void
}

/** One review section: editable title, ordered multiline points, collapse, reorder, remove. */
export function ReviewSection({ section, index, count, onChange, onMove, onRemove }: Props) {
  const [collapsed, setCollapsed] = useState(false)
  const filled = section.items.filter((i) => i.text.trim()).length
  const bodyId = `section-${section.id}`
  const name = section.title.trim() || 'Untitled section'

  const setItems = (items: Section['items']) => onChange({ ...section, items })
  const addPoint = (after = section.items.length - 1) => {
    const items = [...section.items]
    const item = newItem()
    items.splice(after + 1, 0, item)
    setItems(items)
    requestAnimationFrame(() => document.getElementById(`point-${item.id}`)?.focus())
  }

  return (
    <section className="rounded-md border border-line" aria-label={name}>
      <div className="flex flex-wrap items-center justify-end gap-1 px-1.5 py-1.5">
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-expanded={!collapsed}
          aria-controls={bodyId}
          aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${name}`}
          className={iconButton}
        >
          <ChevronDown className={`size-4 transition-transform ${collapsed ? '-rotate-90' : ''}`} strokeWidth={2} />
        </button>
        <input
          value={section.title}
          onChange={(e) => onChange({ ...section, title: e.target.value })}
          placeholder="Section title"
          aria-label={`Section ${index + 1} title`}
          className="h-10 min-w-0 flex-1 max-sm:basis-[calc(100%-3rem)] sm:h-9 rounded px-2 text-[15px] font-semibold placeholder:font-normal placeholder:text-faint hover:bg-raised focus:bg-surface focus:outline-none focus:ring-2 focus:ring-accent/25"
        />
        {collapsed && <span className="mr-auto shrink-0 px-1 text-[12px] text-muted tabular-nums">{filled} {filled === 1 ? 'point' : 'points'}</span>}
        <button type="button" onClick={() => onMove(-1)} disabled={index === 0} aria-label={`Move ${name} up`} title="Move up" className={iconButton}>
          <ArrowUp className="size-4" strokeWidth={1.75} />
        </button>
        <button type="button" onClick={() => onMove(1)} disabled={index === count - 1} aria-label={`Move ${name} down`} title="Move down" className={iconButton}>
          <ArrowDown className="size-4" strokeWidth={1.75} />
        </button>
        <button type="button" onClick={onRemove} aria-label={`Remove ${name}`} title="Remove section" className={iconButton}>
          <Trash2 className="size-4" strokeWidth={1.75} />
        </button>
      </div>

      <div id={bodyId} hidden={collapsed} className="review-points border-t border-rule px-3 pt-3 pb-3">
        <ol className="space-y-2">
          {section.items.map((item, i) => (
            <li key={item.id} className="flex flex-wrap items-start gap-x-2 gap-y-1">
              <span aria-hidden="true" className="mt-[15px] size-1.5 shrink-0 rounded-full bg-faint" />
              <AutoTextarea
                id={`point-${item.id}`}
                value={item.text}
                onChange={(e) => setItems(section.items.map((x) => (x.id === item.id ? { ...x, text: e.target.value } : x)))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault()
                    addPoint(i)
                  }
                }}
                placeholder="Feedback or observation"
                aria-label={`${name}, point ${i + 1}`}
                className="min-h-10 min-w-0 flex-1 max-sm:basis-[calc(100%-1rem)] resize-none rounded-md border border-control bg-surface px-3 py-2 text-[15px] leading-relaxed placeholder:text-faint focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 sm:text-sm"
              />
              <div className="ml-auto flex shrink-0 gap-1 sm:gap-0">
                <button type="button" onClick={() => setItems(move(section.items, i, -1))} disabled={i === 0} aria-label={`Move point ${i + 1} up`} className={iconButton}>
                  <ArrowUp className="size-3.5" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  onClick={() => setItems(move(section.items, i, 1))}
                  disabled={i === section.items.length - 1}
                  aria-label={`Move point ${i + 1} down`}
                  className={iconButton}
                >
                  <ArrowDown className="size-3.5" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  onClick={() => setItems(section.items.length > 1 ? section.items.filter((x) => x.id !== item.id) : [newItem()])}
                  aria-label={`Remove point ${i + 1}`}
                  className={iconButton}
                >
                  <X className="size-3.5" strokeWidth={1.75} />
                </button>
              </div>
            </li>
          ))}
        </ol>
        <button
          type="button"
          onClick={() => addPoint()}
          className="mt-2 ml-3.5 inline-flex h-10 sm:h-8 items-center gap-1.5 rounded px-2 text-[13px] font-medium text-accent hover:bg-raised"
        >
          <Plus aria-hidden="true" className="size-3.5" strokeWidth={2} />
          Add point
        </button>
      </div>
    </section>
  )
}
