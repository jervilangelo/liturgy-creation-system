import { Activity, BarChart3, Bell, KeyRound, UserRoundPen, CalendarRange, LayoutDashboard, ListChecks, LogOut, Music, PanelLeft, ShieldAlert, ShieldCheck, Users, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Appearance } from '../components/Appearance'
import { BrandLogo } from '../components/BrandLogo'
import { adminHref, goAdmin, useAdmin, type AdminView } from './context'

type NavItem = { page: AdminView['page']; label: string; icon: typeof Users }

const GROUPS: { name: string; items: NavItem[] }[] = [
  { name: 'Overview', items: [
    { page: 'overview', label: 'Workspace Overview', icon: LayoutDashboard },
    { page: 'analytics', label: 'Assignment Analytics', icon: BarChart3 },
    { page: 'assignments', label: 'Assignment History', icon: CalendarRange },
  ] },
  { name: 'Management', items: [
    { page: 'accounts', label: 'Account Management', icon: KeyRound },
    { page: 'planners', label: 'Planner Profiles', icon: UserRoundPen },
    { page: 'volunteers', label: 'Volunteer Management', icon: Users },
    { page: 'lovs', label: 'LOV Management', icon: ListChecks },
  ] },
  { name: 'Analytics', items: [{ page: 'songs', label: 'Song Library Analytics', icon: Music }] },
  { name: 'System', items: [
    { page: 'health', label: 'System Health', icon: Activity },
    { page: 'security', label: 'Security Logs', icon: ShieldAlert },
  ] },
]
const NAV = GROUPS.flatMap((g) => g.items)

/** The Admin Console's own frame: a minimal sidebar (a drawer on smaller screens), never the workspace modules. */
export function AdminLayout({ view, onSignOut, children }: { view: AdminView; onSignOut: () => void; children: ReactNode }) {
  const { label, openIncidents } = useAdmin()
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
        <nav className="admin-nav">
          {GROUPS.map((g) => (
            <div key={g.name} className="admin-nav-group" role="group" aria-labelledby={'nav-' + g.name}>
              <p id={'nav-' + g.name} className="admin-side-kicker">{g.name}</p>
              {g.items.map(({ page, label: text, icon: Icon }) => (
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
                  <span>{text}</span>
                  {page === 'security' && openIncidents > 0 && <span className="admin-badge" aria-label={`${openIncidents} open`}>{openIncidents}</span>}
                </a>
              ))}
            </div>
          ))}
        </nav>
        <div className="admin-side-foot">
          <p className="admin-side-kicker">Account</p>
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
          <a className="admin-bell" href={adminHref({ page: 'security' })} onClick={(e) => { e.preventDefault(); goAdmin({ page: 'security' }) }}
            aria-label={openIncidents ? `Security notifications: ${openIncidents} open ${openIncidents === 1 ? 'incident' : 'incidents'}` : 'Security notifications: none open'}>
            <Bell aria-hidden="true" size={18} strokeWidth={1.75} />
            {openIncidents > 0 && <span className="admin-badge">{openIncidents > 99 ? '99+' : openIncidents}</span>}
          </a>
        </header>
        <main className="admin-content">{children}</main>
      </div>
    </div>
  )
}
