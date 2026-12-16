import type { Layout, Mark } from '../utils/studyLayout'
import { useSyncExternalStore } from 'react'

import { referenceKey, type Edition } from '../../shared/editions'

type Layer={marks:Mark[];layout?:Layout}
export interface Study {
  layers?:Partial<Record<Edition,Layer>>
  id: string
  title: string
  reference: string
  notes: string
  marks: Mark[]
  layout?: Layout
  created: number
  updated: number
  size: number
  width: number
}

type Library = {
  items: Study[]
  current: string
  status: 'Opening' | 'Saving' | 'Saved' | 'Unavailable'
}

let library: Library = { items: [], current: '', status: 'Opening' }
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}
function publish(change: Partial<Library>) {
  library = { ...library, ...change }
  listeners.forEach((fn) => fn())
}

let db: IDBDatabase | undefined
const dirty = new Set<string>()
let revision = 0
let timer: number | undefined
let opening = false

// Keep the in-memory copy until IndexedDB confirms the transaction, even across module switches.
export function flush() {
  window.clearTimeout(timer)
  if (!db) return
  const version = revision
  const failed = () => { if (revision === version) publish({ status: 'Unavailable' }) }
  try {
    const tx = db.transaction(['sessions','settings'], 'readwrite')
    tx.onabort = failed
    tx.oncomplete = () => {
      if (revision !== version) return
      dirty.clear()
      publish({ status: 'Saved' })
    }
    tx.objectStore('settings').put(library.current, 'last')
    const sessions = tx.objectStore('sessions')
    for (const id of dirty) {
      const study = library.items.find((s) => s.id === id)
      if (study) sessions.put(study)
      else sessions.delete(id)
    }
  } catch { failed() }
}

function change(items: Study[], current: string, id?: string) {
  if (id) dirty.add(id)
  revision++
  publish({ items, current, status: db ? 'Saving' : 'Unavailable' })
  window.clearTimeout(timer)
  if (db) timer = window.setTimeout(flush, 300)
}

export function editStudy(id: string, patch: Partial<Pick<Study,'notes'|'title'|'size'|'width'|'marks'|'layout'|'layers'>>) {
  const item = library.items.find((s) => s.id === id)
  if (item) change([{ ...item, ...patch, updated: Date.now() }, ...library.items.filter((s) => s !== item)], library.current, id)
}
export function layerFor(study:Study,edition:Edition):Layer {
  return edition==='ESV'?study:study.layers?.[edition]??{marks:[]}
}
export function saveLayer(id:string,edition:Edition,layer:Layer){
  if(edition==='ESV')return editStudy(id,layer)
  const item=library.items.find(s=>s.id===id)
  if(item)editStudy(id,{layers:{...item.layers,[edition]:layer}})
}
export function createStudy(reference: string, source?: Study) {
  const now = Date.now()
  const id = crypto.randomUUID()
  const current = library.items.find((s) => s.id === library.current)
  const study = {
    notes: '', marks: [], size: current?.size ?? 19, width: current?.width ?? 700, ...source,
    reference, id, title: source ? source.title + ' (copy)' : reference, updated: now, created: now,
  }
  change([study, ...library.items], id, id)
  return study
}
export function visitReference(reference:string) {
  const current = library.items.find(s=>s.id===library.current)
  if (current && referenceKey(current.reference) === referenceKey(reference)) return
  const existing = library.items.find(s=>referenceKey(s.reference)===referenceKey(reference))
  if (existing) openStudy(existing.id)
  else createStudy(reference)
}
export function openStudy(id: string) { change(library.items, id) }
export function deleteStudy(id: string) {
  const items = library.items.filter((s) => s.id !== id)
  change(items, id === library.current ? items[0]?.id ?? '' : library.current, id)
  flush()
}

export function loadStudies() {
  if (opening) return
  if (db) { flush(); return }
  opening = true
  const failed = () => { opening = false; publish({ status: 'Unavailable' }) }
  try {
    const req = indexedDB.open('eccm-personal-studies', 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('sessions', { keyPath: 'id' })
      req.result.createObjectStore('settings')
    }
    req.onerror = failed
    req.onblocked = failed
    req.onsuccess = () => {
      const tx = req.result.transaction(['sessions','settings'])
      const items = tx.objectStore('sessions').getAll()
      const last = tx.objectStore('settings').get('last')
      tx.onabort = failed
      tx.oncomplete = () => {
        db = req.result
        opening = false
        db.onversionchange = () => { db?.close(); db = undefined; failed() }
        const stored: Study[] = items.result.map((s:Study)=>({...s,marks:s.marks??[]})).filter((s: Study) => !dirty.has(s.id))
        const all = [...library.items.filter((s) => dirty.has(s.id)), ...stored].sort((a,b) => b.updated - a.updated)
        publish({ items: all, current: library.current || last.result || all[0]?.id || '', status: 'Saved' })
        if (dirty.size) flush()
      }
    }
  } catch { failed() }
}

export function useStudies() {
  return useSyncExternalStore(subscribe, () => library)
}
window.addEventListener('pagehide', () => { if (library.status === 'Saving') flush() })
document.addEventListener('visibilitychange', () => { if (document.hidden && library.status === 'Saving') flush() })
window.addEventListener('beforeunload', (e) => {
  if (dirty.size && library.status === 'Unavailable') { e.preventDefault(); e.returnValue = '' }
})
loadStudies()
