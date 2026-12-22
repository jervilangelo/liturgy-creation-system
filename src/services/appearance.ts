import { useSyncExternalStore } from 'react'
import { DEFAULT_THEME, modeFrom, resolveMode, themeFrom, type Mode, type Theme } from '../utils/appearance'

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

function apply(mode: Mode, paper: boolean, design: Theme = currentTheme()) {
  const theme = resolveMode(mode, scheme.matches)
  if (theme !== root.dataset.theme || design !== root.dataset.uiTheme) {
    root.classList.add('changing-theme')
    window.clearTimeout(timer)
    timer = window.setTimeout(() => root.classList.remove('changing-theme'), 240)
  }
  root.dataset.theme = theme
  root.dataset.appearance = mode
  root.dataset.paper = String(paper)
  root.dataset.uiTheme = design
  // The browser's toolbar colour follows the theme's own background.
  chrome.content = getComputedStyle(root).getPropertyValue('--color-ground').trim() || (theme === 'dark' ? '#111315' : '#f4f4f2')
  listeners.forEach(fn => fn())
}

const current = () => modeFrom(root.dataset.appearance ?? null)
const currentTheme = () => themeFrom(root.dataset.uiTheme ?? null)
export const useTheme = () => useSyncExternalStore(subscribe, currentTheme)
const paper = () => root.dataset.paper === 'true'
const darkReading = () => root.dataset.theme === 'dark' && !paper()
export const useAppearance = () => useSyncExternalStore(subscribe, current)
export const usePaper = () => useSyncExternalStore(subscribe, paper)
export const useDarkReading = () => useSyncExternalStore(subscribe, darkReading)
const dark = () => root.dataset.theme === 'dark'
/** Whether the resolved appearance is dark (Dark Mode, or System Default on a dark device). */
export const useDark = () => useSyncExternalStore(subscribe, dark)

function persist(key:string, value:string) {
  try { localStorage.setItem(key, value) } catch { /* The in-memory preference lasts for this page. */ }
}
export function setAppearance(mode:Mode) {
  apply(mode,paper())
  persist('eccm.appearance',mode)
}
/** Theme and appearance are independent: changing one never resets the other. */
export function setTheme(design:Theme) {
  apply(current(),paper(),design)
  persist('eccm.theme',design)
}
export function resetAppearance() {
  apply('light',paper(),DEFAULT_THEME)
  persist('eccm.appearance','light')
  persist('eccm.theme',DEFAULT_THEME)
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
  if(event.key==='eccm.theme')apply(current(),paper(),themeFrom(event.newValue))
  if(event.key===null)apply(modeFrom(null),false,DEFAULT_THEME)
})
