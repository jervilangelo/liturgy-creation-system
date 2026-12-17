import { formatServiceDate } from '../utils/dateUtils'
import { Appearance } from './Appearance'
import { BookOpen, CalendarDays, ClipboardList, Music2, Newspaper, Check, ChevronDown, LogOut } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { navigate, type Module } from '../lib/router'

const logoSrc = `${import.meta.env.BASE_URL}img/logo.png`

const MODULES: { id: Module; label: string }[] = [
  { id: 'planning', label: 'Liturgy Planning' },
  { id: 'worship', label: 'Worship Planning' },
  { id: 'bulletin', label: 'Bulletin' },
  { id: 'review', label: 'Service Review' },
  { id: 'study', label: 'Study Area' },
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

const icons = { planning: CalendarDays, worship: Music2, bulletin: Newspaper, review: ClipboardList, study: BookOpen }

function ModuleRail({ module, savedDate }: { module: Module; savedDate?: string }) {
  return (
    <div className="module-rail print:hidden">
      <img src={logoSrc} width={990} height={830} alt="Evangelical Covenant Church Manila" />
      <nav aria-label="Workspaces">
        {MODULES.map(({ id, label }) => {
          const Icon = icons[id]
          return (
            <button key={id} type="button" aria-current={module === id ? 'page' : undefined} onClick={() => navigate(id)}>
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
    </div>
  )
}

export function Header({ onSignOut, status, module, savedDate }: { savedDate?: string; onSignOut?: () => void; status?: ReactNode; module?: Module }) {
  return (
    <>
      {module && <ModuleRail module={module} savedDate={savedDate} />}
      <header className="app-header border-b border-line bg-ground print:hidden">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-1 px-3 sm:gap-3 sm:px-6">
          <img
            src={logoSrc}
            alt="Evangelical Covenant Church Manila"
            width={990}
            height={830}
            className="h-8 w-auto sm:h-10 shrink-0"
          />
          {module ? (
            <ModuleSwitcher module={module} />
          ) : (
            <h1 className="text-[15px] sm:text-[17px] font-semibold tracking-tight">Liturgy Planning</h1>
          )}
          <div className="ml-auto flex items-center gap-1">{status}<Appearance /></div>
          {onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              className="inline-flex h-11 items-center sm:h-9 gap-1.5 rounded-md px-2.5 text-sm text-muted transition-colors hover:bg-raised hover:text-ink"
            >
              <LogOut aria-hidden="true" className="size-4" strokeWidth={1.75} />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          )}
        </div>
      </header>
    </>
  )
}
