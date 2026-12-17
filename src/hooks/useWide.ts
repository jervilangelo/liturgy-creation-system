import { useSyncExternalStore } from 'react'

const wide = matchMedia('(min-width: 1024px)')
/** True on the split-view layout (1024 px and wider). */
export const useWide = () =>
  useSyncExternalStore(
    (fn) => (wide.addEventListener('change', fn), () => wide.removeEventListener('change', fn)),
    () => wide.matches,
  )
