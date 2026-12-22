import { lazy, Suspense } from 'react'
import Root from './Root'

// /admin is the private Admin Console: its own bundle and session, never the workspace.
const AdminApp = lazy(() => import('./admin/AdminApp'))
const path = location.pathname.slice(import.meta.env.BASE_URL.replace(/\/$/, '').length)
const isAdmin = path === '/admin' || path.startsWith('/admin/')

export default function Entry() {
  return isAdmin ? <Suspense fallback={null}><AdminApp /></Suspense> : <Root />
}
