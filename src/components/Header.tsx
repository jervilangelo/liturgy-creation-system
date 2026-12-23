import { formatServiceDate } from '../utils/dateUtils'
import { Appearance } from './Appearance'
import { PhClock } from './PhClock'
import { Blocks, BookOpen, ListMusic, LibraryBig, CalendarDays, ClipboardList, Music2, Newspaper, Check, ChevronDown, LayoutGrid, LogOut, PanelLeft } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { navigate, type Module } from '../lib/router'
import { APP_NAME } from '../config/brand'
import { AnimatedLogo } from './AnimatedLogo'
import { BrandLogo } from './BrandLogo'

const MODULES: { id: Module; label: string }[] = [
  { id: 'planning', label: 'Liturgy Planning' },
  { id: 'worship', label: 'Worship Planning' },
  { id: 'suggestions', label: 'Song Suggestion' },
  { id: 'bulletin', label: 'Bulletin' },
  { id: 'review', label: 'Service Review' },
  { id: 'study', label: 'Study Area' },
  { id: 'kids', label: 'Kids Ministry' },
  { id: 'resources', label: 'Resources' },
  { id: 'misc', label: 'Miscellaneous' },
]

/** Module title; a switcher when the Service Review module is available (signed-in production). */
function ModuleSwitcher({ module }: { module: Module }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const current = MODULES.find((m) => m.id === module)!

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

  return (
    <div ref={ref} className="relative shrink-0">
      <h1 className="text-[15px] sm:text-[17px] font-semibold tracking-tight">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-haspopup="menu"
          aria-expanded={open}
          className="-ml-2 inline-flex h-11 items-center sm:h-9 gap-1.5 whitespace-nowrap rounded-md px-2 transition-colors hover:bg-raised"
        >
          <span>{current.label}</span>
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted" strokeWidth={2} />
        </button>
      </h1>
      {open && (
        <div role="menu" className="absolute left-0 top-full z-30 mt-1 w-56 rounded-md border border-line bg-surface p-1 shadow-[0_10px_28px_rgba(0,0,0,0.12)]">
          {MODULES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="menuitemradio"
              aria-checked={m.id === module}
              onClick={() => {
                setOpen(false)
                navigate(m.id)
              }}
              className="flex h-11 w-full sm:h-10 items-center justify-between gap-2 rounded px-3 text-left text-sm hover:bg-raised"
            >
              <span className={m.id === module ? 'font-medium' : ''}>{m.label}</span>
              {m.id === module && <Check aria-hidden="true" className="size-4 text-accent" strokeWidth={2} />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

const icons = { planning: CalendarDays, worship: Music2, suggestions: ListMusic, bulletin: Newspaper, review: ClipboardList, study: BookOpen, kids: Blocks, resources: LibraryBig, misc: LayoutGrid }

/** The sidebar on wide screens; below 1200px the same sidebar opens as a drawer from the menu button. */
function ModuleRail({ module, savedDate, open, onClose, onSignOut }: {
  module: Module
  savedDate?: string
  open: boolean
  onClose: () => void
  onSignOut?: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    ref.current?.querySelector<HTMLElement>('[aria-current]')?.focus()
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [open, onClose])
  return (
    <>
      <div ref={ref} id="module-rail" className={'module-rail print:hidden' + (open ? ' is-open' : '')}>
        <AnimatedLogo variant="horizontal" mode="once" className="rail-brand" />
        <div className="rail-clock">Philippine Time<PhClock /></div>
        <nav aria-label="Workspaces">
          {MODULES.map(({ id, label }) => {
            const Icon = icons[id]
            return (
              <button
                key={id}
                type="button"
                aria-current={module === id ? 'page' : undefined}
                onClick={() => {
                  onClose()
                  navigate(id)
                }}
              >
                <Icon aria-hidden="true" size={18} strokeWidth={1.75} />
                {label}
              </button>
            )
          })}
        </nav>
        {savedDate && (
          <div className="rail-record">
            <p>Saved liturgy</p>
            <time dateTime={savedDate}><CalendarDays size={16} aria-hidden="true" />{formatServiceDate(savedDate)}</time>
          </div>
        )}
        {onSignOut && (
          <button type="button" className="rail-signout" onClick={onSignOut}>
            <LogOut aria-hidden="true" size={18} strokeWidth={1.75} />
            Sign out
          </button>
        )}
      </div>
      {open && <button type="button" className="rail-scrim" aria-label="Close navigation" tabIndex={-1} onClick={onClose} />}
    </>
  )
}

export function Header({ onSignOut, status, module, savedDate }: { savedDate?: string; onSignOut?: () => void; status?: ReactNode; module?: Module }) {
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  const toggle = useRef<HTMLButtonElement>(null)
  return (
    <>
      {module && (
        <ModuleRail
          module={module}
          savedDate={savedDate}
          open={open}
          onSignOut={onSignOut}
          onClose={() => {
            close()
            toggle.current?.focus()
          }}
        />
      )}
      <header className="app-header border-b border-line bg-ground print:hidden">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-1 px-3 sm:gap-3 sm:px-6">
          {module && (
            <button
              ref={toggle}
              type="button"
              className="nav-toggle"
              aria-label="Show workspaces"
              aria-controls="module-rail"
              aria-expanded={open}
              onClick={() => setOpen(true)}
            >
              <PanelLeft aria-hidden="true" size={20} strokeWidth={1.75} />
            </button>
          )}
          <BrandLogo variant="sidebar" className="header-logo shrink-0" />

          {module ? (
            <ModuleSwitcher module={module} />
          ) : (
            <h1 className="text-[15px] sm:text-[17px] font-semibold tracking-tight">{APP_NAME}</h1>
          )}
          <div className="ml-auto flex items-center gap-1">{status}<PhClock /><Appearance /></div>
          {onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              className="header-signout inline-flex h-11 items-center sm:h-9 gap-1.5 rounded-md px-2.5 text-sm text-muted transition-colors hover:bg-raised hover:text-ink"
            >
              <LogOut aria-hidden="true" className="size-4" strokeWidth={1.75} />
              <span className="hidden min-[1100px]:inline">Sign out</span>
            </button>
          )}
        </div>
      </header>
    </>
  )
}
