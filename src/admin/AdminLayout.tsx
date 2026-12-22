import { BarChart3, CalendarRange, LogOut, PanelLeft, ShieldCheck, Users, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Appearance } from '../components/Appearance'
import { BrandLogo } from '../components/BrandLogo'
import { adminHref, goAdmin, useAdmin, type AdminView } from './context'

const NAV = [
  { page: 'overview', label: 'Overview', icon: BarChart3 },
  { page: 'volunteers', label: 'Volunteer Management', icon: Users },
  { page: 'assignments', label: 'Assignment History', icon: CalendarRange },
] as const

/** The Admin Console's own frame: a minimal sidebar (a drawer on smaller screens), never the workspace modules. */
export function AdminLayout({ view, onSignOut, children }: { view: AdminView; onSignOut: () => void; children: ReactNode }) {
  const { label } = useAdmin()
  const [open, setOpen] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  const current = view.page === 'profile' ? 'volunteers' : view.page
  const title = NAV.find((n) => n.page === current)!.label
  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [open])
  useEffect(() => {
    document.title = `${title} · Administration · ECCM Workspace`
  }, [title])

  return (
    <div className="admin-shell">
      <aside id="admin-nav" className={'admin-side' + (open ? ' is-open' : '')} aria-label="Administration">
        <div className="admin-side-head">
          <BrandLogo variant="sidebar" className="admin-brand" />
          <button type="button" className="admin-close" aria-label="Close navigation" onClick={() => { setOpen(false); toggle.current?.focus() }}><X size={18} /></button>
        </div>
        <p className="admin-side-kicker">Administration</p>
        <nav>
          {NAV.map(({ page, label: text, icon: Icon }) => (
            <a
              key={page}
              href={adminHref({ page } as AdminView)}
              aria-current={current === page ? 'page' : undefined}
              onClick={(e) => {
                e.preventDefault()
                setOpen(false)
                goAdmin({ page } as AdminView)
              }}
            >
              <Icon aria-hidden="true" size={18} strokeWidth={1.75} />
              {text}
            </a>
          ))}
        </nav>
        <div className="admin-side-foot">
          <p className="admin-account" title={label}><ShieldCheck aria-hidden="true" size={16} strokeWidth={1.75} /><span>{label}</span></p>
          <div className="admin-foot-row">
            <Appearance />
            <button type="button" className="admin-signout" onClick={onSignOut}><LogOut aria-hidden="true" size={16} strokeWidth={1.75} /> Sign Out</button>
          </div>
        </div>
      </aside>
      {open && <button type="button" className="admin-scrim" aria-label="Close navigation" tabIndex={-1} onClick={() => setOpen(false)} />}
      <div className="admin-main">
        <header className="admin-top">
          <button ref={toggle} type="button" className="admin-menu" aria-label="Show navigation" aria-controls="admin-nav" aria-expanded={open} onClick={() => setOpen(true)}>
            <PanelLeft aria-hidden="true" size={20} strokeWidth={1.75} />
          </button>
          <h1>{title}</h1>
        </header>
        <main className="admin-content">{children}</main>
      </div>
    </div>
  )
}
