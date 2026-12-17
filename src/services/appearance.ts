import { useSyncExternalStore } from 'react'
import { modeFrom, resolveMode, type Mode } from '../utils/appearance'

const root = document.documentElement
const scheme = matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<() => void>()
const chrome = document.createElement('meta')
chrome.name = 'theme-color'
document.head.append(chrome)
let timer: number

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

function apply(mode: Mode, paper: boolean) {
  const theme = resolveMode(mode, scheme.matches)
  if (theme !== root.dataset.theme) {
    root.classList.add('changing-theme')
    window.clearTimeout(timer)
    timer = window.setTimeout(() => root.classList.remove('changing-theme'), 240)
  }
  root.dataset.theme = theme
  root.dataset.appearance = mode
  root.dataset.paper = String(paper)
  chrome.content = theme === 'dark' ? '#111315' : '#f4f4f2'
  listeners.forEach(fn => fn())
}

const current = () => modeFrom(root.dataset.appearance ?? null)
const paper = () => root.dataset.paper === 'true'
const darkReading = () => root.dataset.theme === 'dark' && !paper()
export const useAppearance = () => useSyncExternalStore(subscribe, current)
export const usePaper = () => useSyncExternalStore(subscribe, paper)
export const useDarkReading = () => useSyncExternalStore(subscribe, darkReading)

function persist(key:string, value:string) {
  try { localStorage.setItem(key, value) } catch { /* The in-memory preference lasts for this page. */ }
}
export function setAppearance(mode:Mode) {
  apply(mode,paper())
  persist('eccm.appearance',mode)
}
export function setPaper(value:boolean) {
  apply(current(),value)
  persist('eccm.paper',String(value))
}
apply(current(),paper())
scheme.addEventListener('change',()=>{
  if(current()==='system')apply('system',paper())
})
window.addEventListener('storage',event=>{
  if(event.key==='eccm.appearance')apply(modeFrom(event.newValue),paper())
  if(event.key==='eccm.paper')apply(current(),event.newValue==='true')
  if(event.key===null)apply(modeFrom(null),false)
})
