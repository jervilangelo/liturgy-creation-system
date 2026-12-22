import { createContext, useContext } from 'react'
import type { Declaration, Volunteer } from '../../shared/assignmentHistory'
import type { AuditEntry, HistoryData } from './data'

export type AdminView =
  | { page: 'overview' }
  | { page: 'volunteers' }
  | { page: 'assignments'; month?: string; volunteer?: string }
  | { page: 'profile'; id: string }

const base = import.meta.env.BASE_URL.replace(/\/$/, '')

export function parseAdminPath(pathname = location.pathname, search = location.search): AdminView {
  const path = pathname.slice(base.length).replace(/\/+$/, '')
  const q = new URLSearchParams(search)
  const profile = /^\/admin\/volunteers\/([0-9a-f-]{36})$/.exec(path)
  if (profile) return { page: 'profile', id: profile[1] }
  if (path === '/admin/volunteers') return { page: 'volunteers' }
  if (path === '/admin/assignments') return { page: 'assignments', month: q.get('month') ?? undefined, volunteer: q.get('volunteer') ?? undefined }
  return { page: 'overview' }
}

export function adminHref(view: AdminView): string {
  if (view.page === 'profile') return `${base}/admin/volunteers/${view.id}`
  if (view.page === 'volunteers') return `${base}/admin/volunteers`
  if (view.page === 'assignments') {
    const q = new URLSearchParams()
    if (view.month) q.set('month', view.month)
    if (view.volunteer) q.set('volunteer', view.volunteer)
    return `${base}/admin/assignments${q.size ? '?' + q : ''}`
  }
  return `${base}/admin/overview`
}

export function goAdmin(view: AdminView) {
  window.history.pushState(null, '', adminHref(view))
  window.dispatchEvent(new PopStateEvent('popstate'))
}

export interface AdminData {
  label: string
  today: string
  volunteers: Volunteer[] | null
  volunteersError: string | null
  reloadVolunteers: () => Promise<void>
  history: HistoryData | null
  historyError: string | null
  historyStale: boolean
  historyLoading: boolean
  refreshHistory: (fresh: boolean) => Promise<void>
  declarations: Declaration[]
  audit: AuditEntry[]
  reloadAudit: () => Promise<void>
}

export const AdminContext = createContext<AdminData | null>(null)
export function useAdmin(): AdminData {
  const v = useContext(AdminContext)
  if (!v) throw new Error('AdminContext missing')
  return v
}
