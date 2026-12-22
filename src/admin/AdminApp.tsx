import { useCallback, useEffect, useMemo, useState } from 'react'
import { manilaToday, type Volunteer } from '../../shared/assignmentHistory'
import { Activity } from '../components/Skeleton'
import { BrandLogo } from '../components/BrandLogo'
import { primaryButton } from '../components/ActionButtons'
import { AdminContext, parseAdminPath, type AdminData, type AdminView } from './context'
import { adminDb, adminSignOut, confirmAdmin, fetchHistory, lastHistory, loadAudit, loadDeclarations, loadVolunteers, openIncidents, type AuditEntry, type HistoryData } from './data'
import { AdminLayout } from './AdminLayout'
import { AdminLogin } from './AdminLogin'
import { Overview } from './Overview'
import { VolunteersPage } from './Volunteers'
import { ProfilePage } from './Profile'
import { HistoryPage } from './History'
import { WorkspaceOverview } from './WorkspaceOverview'
import { LovPage } from './LovPage'
import { SongsPage } from './SongsPage'
import { HealthPage } from './HealthPage'
import { SecurityPage } from './SecurityPage'
import { AccountsPage } from './AccountsPage'
import { PlannersPage } from './PlannersPage'
import './admin.css'

const IDLE_MS = 30 * 60_000
const MAX_MS = 8 * 60 * 60_000

type Gate = { state: 'checking' } | { state: 'signed-out'; notice?: string } | { state: 'signed-in'; label: string }

/** /admin: the private Admin Console. Nothing here renders until the database confirms the administrator. */
export default function AdminApp() {
  const [gate, setGate] = useState<Gate>({ state: 'checking' })

  useEffect(() => {
    document.title = 'Administration · ECCM Workspace'
    let live = true
    void confirmAdmin().then((me) => {
      if (!live) return
      if (me) setGate({ state: 'signed-in', label: me.label })
      else {
        void adminSignOut()
        setGate({ state: 'signed-out' })
      }
    })
    const sub = adminDb?.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' && live) setGate((g) => (g.state === 'signed-in' ? { state: 'signed-out', notice: 'You signed out of the Admin Console.' } : g))
    })
    return () => {
      live = false
      sub?.data.subscription.unsubscribe()
    }
  }, [])

  // Session limits: 30 minutes without activity, or 8 hours in all.
  useEffect(() => {
    if (gate.state !== 'signed-in') return
    let last = Date.now()
    const touch = () => (last = Date.now())
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    for (const e of events) window.addEventListener(e, touch, { passive: true })
    const timer = window.setInterval(() => {
      const since = Number(sessionStorage.getItem('eccm-admin-since') ?? Date.now())
      if (Date.now() - last > IDLE_MS || Date.now() - since > MAX_MS) {
        void adminSignOut().then(() => setGate({ state: 'signed-out', notice: 'Your admin session ended. Sign in again to continue.' }))
      }
    }, 30_000)
    return () => {
      window.clearInterval(timer)
      for (const e of events) window.removeEventListener(e, touch)
    }
  }, [gate.state])

  if (gate.state === 'checking') return <AdminLoading message="Verifying administrator credentials…" />
  if (gate.state === 'signed-out') return <AdminLogin notice={gate.notice} onSignedIn={(label) => setGate({ state: 'signed-in', label })} />
  return <Console label={gate.label} onSignOut={() => void adminSignOut().then(() => setGate({ state: 'signed-out', notice: 'You signed out of the Admin Console.' }))} />
}

export function AdminLoading({ message, error, onRetry }: { message: string; error?: string | null; onRetry?: () => void }) {
  return (
    <div className="admin-loading">
      <BrandLogo variant="stacked" className="admin-loading-logo" />
      {error ? (
        <>
          <p role="alert">{error}</p>
          {onRetry && <button type="button" className={primaryButton} onClick={onRetry}>Try Again</button>}
        </>
      ) : (
        <p role="status"><Activity /> {message}</p>
      )}
    </div>
  )
}

function Console({ label, onSignOut }: { label: string; onSignOut: () => void }) {
  const [view, setView] = useState<AdminView>(() => parseAdminPath())
  const [volunteers, setVolunteers] = useState<Volunteer[] | null>(null)
  const [volunteersError, setVolunteersError] = useState<string | null>(null)
  const [history, setHistory] = useState<HistoryData | null>(() => lastHistory())
  const [historyStale, setHistoryStale] = useState(() => !!lastHistory())
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [historyLoading, setHistoryLoading] = useState(true)
  const [declarations, setDeclarations] = useState<Awaited<ReturnType<typeof loadDeclarations>>>([])
  const [audit, setAudit] = useState<AuditEntry[]>([])
  const today = useMemo(() => manilaToday(), [])

  useEffect(() => {
    const onPop = () => setView(parseAdminPath())
    window.addEventListener('popstate', onPop)
    if (location.pathname.replace(/\/+$/, '').endsWith('/admin')) window.history.replaceState(null, '', location.pathname.replace(/\/+$/, '') + '/overview')
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const reloadVolunteers = useCallback(async () => {
    try {
      setVolunteers(await loadVolunteers())
      setVolunteersError(null)
    } catch (e) {
      setVolunteersError((e as Error).message)
    }
  }, [])
  const reloadAudit = useCallback(async () => {
    setAudit(await loadAudit().catch(() => []))
  }, [])
  const refreshHistory = useCallback(async (fresh: boolean) => {
    setHistoryLoading(true)
    try {
      setHistory(await fetchHistory(fresh))
      setHistoryStale(false)
      setHistoryError(null)
    } catch (e) {
      setHistoryError((e as Error).message)
      setHistoryStale(true)
    } finally {
      setHistoryLoading(false)
    }
  }, [])

  // First load: state changes only when each request answers.
  useEffect(() => {
    let live = true
    void loadVolunteers().then((v) => live && setVolunteers(v), (e: Error) => live && setVolunteersError(e.message))
    void fetchHistory(false)
      .then((h) => { if (live) { setHistory(h); setHistoryStale(false); setHistoryError(null) } }, (e: Error) => { if (live) { setHistoryError(e.message); setHistoryStale(true) } })
      .finally(() => live && setHistoryLoading(false))
    void loadDeclarations().then((d) => live && setDeclarations(d), () => {})
    void loadAudit().then((a) => live && setAudit(a), () => {})
    return () => {
      live = false
    }
  }, [])

  const [openCount, setOpenCount] = useState(0)
  const refreshIncidents = useCallback(() => {
    void openIncidents().then(setOpenCount, () => {})
  }, [])
  useEffect(() => {
    let live = true
    const load = () => void openIncidents().then((n) => live && setOpenCount(n), () => {})
    load()
    const timer = setInterval(load, 120_000)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [])

  const data: AdminData = { label, today, volunteers, volunteersError, reloadVolunteers, history, historyError, historyStale, historyLoading, refreshHistory, declarations, audit, reloadAudit, openIncidents: openCount, refreshIncidents }

  if (!volunteers) {
    return volunteersError
      ? <AdminLoading message="" error={`Volunteer records could not be loaded. ${volunteersError}`} onRetry={() => void reloadVolunteers()} />
      : <AdminLoading message="Loading volunteer records…" />
  }
  return (
    <AdminContext.Provider value={data}>
      <AdminLayout view={view} onSignOut={onSignOut}>
        {view.page === 'overview' && <WorkspaceOverview />}
        {view.page === 'analytics' && <Overview />}
        {view.page === 'accounts' && <AccountsPage />}
        {view.page === 'planners' && <PlannersPage />}
        {view.page === 'lovs' && <LovPage list={view.list} />}
        {view.page === 'songs' && <SongsPage song={view.song} />}
        {view.page === 'health' && <HealthPage />}
        {view.page === 'security' && <SecurityPage />}
        {view.page === 'volunteers' && <VolunteersPage />}
        {view.page === 'profile' && <ProfilePage id={view.id} />}
        {view.page === 'assignments' && <HistoryPage month={view.month} volunteer={view.volunteer} />}
      </AdminLayout>
    </AdminContext.Provider>
  )
}
