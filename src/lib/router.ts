import { useEffect, useState } from 'react'

/**
 * Minimal path routing for the modules (no router dependency). Vercel rewrites
 * /service-review to the app, so direct visits and refreshes work.
 */
export const ROUTES = { planning: '/', worship: '/worship-planning', suggestions: '/song-suggestion', bulletin: '/bulletin', review: '/service-review', study: '/study-area', misc: '/miscellaneous', kids: '/kids-ministry', resources: '/resources' } as const
export type Module = keyof typeof ROUTES

const base = import.meta.env.BASE_URL.replace(/\/$/, '')

export function currentModule(pathname = window.location.pathname): Module {
  const path = pathname.slice(base.length).replace(/\/+$/, '')
  if (path === ROUTES.worship) return 'worship'
  if (path === ROUTES.suggestions) return 'suggestions'
  if (path === ROUTES.bulletin) return 'bulletin'
  if (path === ROUTES.misc) return 'misc'
  if (path === ROUTES.kids) return 'kids'
  if (path === ROUTES.resources) return 'resources'
  return path === ROUTES.study ? 'study' : path === ROUTES.review ? 'review' : 'planning'
}

/** A page with unsaved work can ask before the module changes. */
let guard: (() => boolean) | null = null
export function setNavigationGuard(fn: (() => boolean) | null) {
  guard = fn
}

export function navigate(module: Module, search = '') {
  if (currentModule() === module && !search) return
  if (guard && !guard()) return
  window.history.pushState(null, '', `${base}${ROUTES[module]}${search}`)
  window.dispatchEvent(new PopStateEvent('popstate'))
}

export function useModule(): Module {
  const [module, setModule] = useState(() => currentModule())
  useEffect(() => {
    const onPop = () => setModule(currentModule())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  return module
}
