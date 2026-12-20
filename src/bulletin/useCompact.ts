import { useSyncExternalStore } from 'react'

/** The editor's compact layout: panels slide over the page (tablets in portrait and phones). */
export const compactQuery = matchMedia('(max-width: 1100px)')
export const useCompact = () =>
  useSyncExternalStore(
    (fn) => (compactQuery.addEventListener('change', fn), () => compactQuery.removeEventListener('change', fn)),
    () => compactQuery.matches,
  )
