import { BookOpen, CalendarDays, Check, CircleAlert, ImageIcon, Lock, RefreshCw, Wallet } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Header } from '../components/Header'
import { ModuleLoading } from '../components/ModuleLoading'
import { MODULE_COPY, useModuleEntry } from '../components/moduleEntry'
import { Activity } from '../components/Skeleton'
import { Toast } from '../components/Toast'
import { loadKids, type KidsData } from '../kids/api'
import { useExtras, when } from '../kids/model'
import { ResourcesTab } from '../kids/ResourcesTab'
import { Schedule } from '../kids/Schedule'
import '../kids/kids.css'

const PosterTab = lazy(() => import('../kids/PosterTab').then((m) => ({ default: m.PosterTab })))
const BudgetTab = lazy(() => import('../kids/BudgetTab').then((m) => ({ default: m.BudgetTab })))

type Tab = 'schedule' | 'resources' | 'poster' | 'budget'
const TABS: { id: Tab; label: string; icon: typeof CalendarDays }[] = [
  { id: 'schedule', label: 'Schedule', icon: CalendarDays },
  { id: 'resources', label: 'Resources', icon: BookOpen },
  { id: 'poster', label: 'Poster', icon: ImageIcon },
  { id: 'budget', label: 'Budget Tracker', icon: Wallet },
]
const REFRESH_AFTER = 2 * 60_000

export default function KidsMinistryPage({ onSignOut }: { onSignOut: () => void }) {
  const [data, setData] = useState<KidsData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [external, setExternal] = useState(false)
  const [tab, setTab] = useState<Tab>(() => (sessionStorage.getItem('kids.tab') as Tab) || 'schedule')
  const [month, setMonth] = useState(() => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }).slice(0, 7))
  const [posterId, setPosterId] = useState<string | null>(null)
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' }>()
  const timer = useRef<number>(undefined)
  const extras = useExtras(true)
  const last = useRef(0)

  const notify = useCallback((message: string, error = false) => {
    window.clearTimeout(timer.current)
    setToast({ message, tone: error ? 'error' : 'success' })
    timer.current = window.setTimeout(() => setToast(undefined), error ? 7000 : 4500)
  }, [])
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const refresh = useCallback(async (manual = false) => {
    setRefreshing(true)
    try {
      const next = await loadKids()
      setData((prev) => {
        if (prev) {
          const sig = (d: KidsData) => d.schedule.rows.map((r) => r.id + r.sig).join()
          if (sig(prev) !== sig(next)) setExternal(true)
        }
        return next
      })
      setLoadError(null)
      last.current = Date.now()
      if (manual) {
        notify('Synced with Google Sheets.')
        void extras.reload()
      }
    } catch (e) {
      setLoadError((e as Error).message)
      if (manual) notify((e as Error).message, true)
    } finally {
      setRefreshing(false)
    }
  }, [notify, extras])

  useEffect(() => {
    let live = true
    loadKids().then(
      (d) => {
        if (!live) return
        setData(d)
        last.current = Date.now()
      },
      (e: Error) => live && setLoadError(e.message),
    )
    return () => {
      live = false
    }
  }, [])
  // Ministry members also edit the sheet directly: re-read when the window comes back after a while.
  useEffect(() => {
    const onFocus = () => document.visibilityState === 'visible' && Date.now() - last.current > REFRESH_AFTER && void refresh()
    document.addEventListener('visibilitychange', onFocus)
    window.addEventListener('focus', onFocus)
    return () => {
      document.removeEventListener('visibilitychange', onFocus)
      window.removeEventListener('focus', onFocus)
    }
  }, [refresh])
  useEffect(() => sessionStorage.setItem('kids.tab', tab), [tab])

  const ready = !!data && extras.state !== 'loading'
  const entry = useModuleEntry(ready ? 'ready' : loadError && !data ? 'failed' : 'loading')
  const detail = !data ? 'Retrieving Sunday School schedules…' : 'Loading class details and food plans…'

  return (
    <div className="workspace kids-page min-h-dvh" data-module={entry.attr}>
      <Header module="kids" onSignOut={onSignOut} />
      <ModuleLoading
        state={entry.state}
        title={MODULE_COPY.kids.title}
        detail={detail}
        error={loadError ?? undefined}
        onRetry={() => void refresh()}
      />
      <main className="kids-main">
        <header className="kids-head">
          <div>
            <h2>Kids Ministry</h2>
            <p>Sunday School schedule, teaching resources, posters, and the monthly budget.</p>
          </div>
          {data && (
            <p className={'kids-sync' + (loadError ? ' is-error' : external ? ' is-external' : '')} role="status" aria-live="polite">
              {refreshing ? <Activity /> : loadError ? <CircleAlert size={15} aria-hidden="true" /> : !data.writable ? <Lock size={15} aria-hidden="true" /> : external ? <RefreshCw size={15} aria-hidden="true" /> : <Check size={15} aria-hidden="true" />}
              <span>
                {refreshing
                  ? 'Synchronizing with Google Sheets…'
                  : loadError
                    ? 'Synchronization failed'
                    : external
                      ? 'Spreadsheet updated externally'
                      : !data.writable
                        ? 'Read-only'
                        : 'Synced with Google Sheets'}
                <small>{loadError ? loadError : `Last synced ${when(data.fetchedAt)}`}</small>
              </span>
              {external && !refreshing && (
                <button type="button" onClick={() => setExternal(false)}>OK</button>
              )}
            </p>
          )}
        </header>
        {data && !data.writable && <p className="kids-banner"><Lock size={16} aria-hidden="true" /> {data.readOnly}</p>}
        {extras.state === 'missing' && <p className="kids-banner is-warn">Food choices, notes, history and the budget need the Kids Ministry database tables. The schedule still works from Google Sheets.</p>}
        {extras.state === 'failed' && <p className="kids-banner is-error">Class details could not be loaded. <button type="button" onClick={() => void extras.reload()}>Retry</button></p>}

        <div className="kids-tabs" role="tablist" aria-label="Kids Ministry">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" role="tab" id={`kids-tab-${id}`} aria-selected={tab === id} aria-controls={`kids-panel-${id}`} onClick={() => setTab(id)}>
              <Icon size={17} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {data && (
          <div role="tabpanel" id={`kids-panel-${tab}`} aria-labelledby={`kids-tab-${tab}`} className="kids-panel">
            {tab === 'schedule' && (
              <Schedule
                data={data}
                extras={extras}
                month={month}
                setMonth={setMonth}
                onData={(d) => {
                  setData(d)
                  setExternal(false)
                  last.current = Date.now()
                }}
                onRefresh={() => void refresh(true)}
                refreshing={refreshing}
                notify={notify}
                onPoster={(id) => {
                  setPosterId(id)
                  setTab('poster')
                }}
              />
            )}
            {tab === 'resources' && <ResourcesTab data={data} onTracker={(tracker) => setData({ ...data, tracker })} notify={notify} />}
            <Suspense fallback={<div className="kids-poster-wait"><Activity /> {tab === 'poster' ? 'Preparing your poster…' : 'Loading monthly expenses…'}</div>}>
              {tab === 'poster' && <PosterTab data={data} extras={extras} selectedId={posterId} onSelect={setPosterId} notify={notify} />}
              {tab === 'budget' && <BudgetTab data={data} extras={extras} month={month} setMonth={setMonth} notify={notify} />}
            </Suspense>
          </div>
        )}
      </main>
      <Toast message={toast?.message ?? null} tone={toast?.tone} />
    </div>
  )
}
