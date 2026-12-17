import { checkScripture, parseVerses } from './content'
import { bookletInfo } from './imposition'
import { fitText, type Measure } from './layout'
import { textOf, type BulletinDoc } from './model'

export interface Issue {
  severity: 'error' | 'warning'
  message: string
  pageId?: string
  elementId?: string
}

/**
 * Checks before download or print. Errors stop the export until fixed or explicitly accepted;
 * warnings are listed. Nothing is changed or hidden to make a check pass.
 */
export function validate(doc: BulletinDoc, measure: Measure, fontsReady: boolean): Issue[] {
  const issues: Issue[] = []
  if (!fontsReady) issues.push({ severity: 'error', message: 'The bulletin fonts are not loaded. Retry before exporting.' })
  const { w, h } = doc.pageSize
  const info = bookletInfo(doc)
  if (info.blanksNeeded)
    issues.push({ severity: 'error', message: `A folded booklet needs a multiple of four pages: add ${info.blanksNeeded} blank page${info.blanksNeeded > 1 ? 's' : ''} (Pages panel).` })
  doc.pages.forEach((page) => {
    const songTitle = page.elements.find((e) => e.type === 'text' && e.bind?.key.startsWith('title:'))
    for (const e of page.elements) {
      const at = { pageId: page.id, elementId: e.id }
      if (e.x < -1 || e.y < -1 || e.x + e.w > w + 1 || e.y + e.h > h + 1)
        issues.push({ severity: 'error', message: `${e.name ?? 'An element'} on ${page.name} extends past the page edge.`, ...at })
      if (e.type === 'image' && !e.src) issues.push({ severity: 'error', message: `An image on ${page.name} is missing.`, ...at })
      if (e.type !== 'text') continue
      const layout = fitText(e, measure)
      if (layout.overflow)
        issues.push({ severity: 'error', message: `${e.name ?? 'Text'} on ${page.name} does not fit its box. Enlarge it, use columns or continue on another page.`, ...at })
      if (e.bind?.key.startsWith('lyrics:') && songTitle && textOf(songTitle as typeof e).trim() && !textOf(e).trim())
        issues.push({ severity: 'warning', message: `${page.name}: the lyrics are empty.`, ...at })
      if (e.bind?.key.startsWith('attribution:') && !textOf(e).trim() && songTitle && textOf(songTitle as typeof e).trim())
        issues.push({ severity: 'warning', message: `${page.name}: no author attribution.`, ...at })
      if (e.bind?.key === 'scripture') {
        const ref = page.elements.find((x) => x.type === 'text' && x.bind?.key === 'readingRef')
        const reference = ref && ref.type === 'text' ? textOf(ref).replace(/\s*\([^)]*\)\s*$/, '') : ''
        const verses = parseVerses(e.paragraphs.map((p) => p.runs.map((r) => (r.sup ? `[${r.text}]` : r.text)).join('')).join(' '))
        const problem = reference && verses.length ? checkScripture(reference, verses) : null
        if (problem) issues.push({ severity: 'error', message: problem, ...at })
        if (e.bind.overridden) issues.push({ severity: 'warning', message: 'The Scripture text was edited by hand: check it against the reference.', ...at })
      }
    }
  })
  return issues
}
