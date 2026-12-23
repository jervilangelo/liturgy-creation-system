/**
 * Studies saved by earlier versions of the Study Area, in this browser's IndexedDB database
 * "eccm-personal-studies". The redesigned Study Area keeps study content in memory only; this reads
 * the old database (never creating or changing it) so people can download what they wrote.
 */
const NAME = 'eccm-personal-studies'

async function exists(): Promise<boolean> {
  if (!('indexedDB' in window)) return false
  if (typeof indexedDB.databases !== 'function') return false
  try {
    return (await indexedDB.databases()).some((d) => d.name === NAME)
  } catch {
    return false
  }
}

async function readAll(): Promise<{ title: string; reference: string; notes: string; updated: number }[]> {
  if (!(await exists())) return []
  return new Promise((resolve) => {
    const req = indexedDB.open(NAME)
    req.onerror = () => resolve([])
    req.onupgradeneeded = () => req.transaction?.abort() // never create or change it
    req.onsuccess = () => {
      const db = req.result
      if (!db.objectStoreNames.contains('sessions')) return (db.close(), resolve([]))
      const all = db.transaction('sessions').objectStore('sessions').getAll()
      all.onsuccess = () => {
        db.close()
        resolve((all.result as { title?: string; reference?: string; notes?: string; updated?: number }[]).map((s) => ({ title: s.title ?? '', reference: s.reference ?? '', notes: s.notes ?? '', updated: s.updated ?? 0 })))
      }
      all.onerror = () => (db.close(), resolve([]))
    }
  })
}

/** True when this browser has older saved studies with notes worth downloading. */
export async function hasLegacyStudies(): Promise<boolean> {
  return (await readAll()).some((s) => s.notes.trim())
}

/** Downloads the older studies' notes as a text file. Drawings were tied to the old layout and aren't included. */
export async function exportLegacyStudies(): Promise<void> {
  const studies = (await readAll()).filter((s) => s.notes.trim()).sort((a, b) => b.updated - a.updated)
  if (!studies.length) return
  const text = studies.map((s) => `${s.title || s.reference}\n${s.reference}${s.updated ? ' · ' + new Date(s.updated).toLocaleDateString('en-PH', { dateStyle: 'medium' }) : ''}\n\n${s.notes.trim()}`).join('\n\n———\n\n')
  const url = URL.createObjectURL(new Blob([text + '\n'], { type: 'text/plain;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'ECCM-Study-Notes-Saved-Earlier.txt'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}