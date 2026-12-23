/**
 * Pasted rich text (Google Docs, Word, Notion) to the plain text the minutes are saved as, keeping
 * the structure that matters: headings become "## Title", bold-only paragraphs "**Title**", list
 * items "- point" (indented when nested), paragraphs their own lines. Text is never rewritten.
 * Returns null when the HTML has no such structure, so the plain-text paste is used as is.
 */
export function htmlToMinutes(html: string): string | null {
  if (!/<(h[1-6]|li|p|div|b|strong)\b/i.test(html)) return null
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.querySelectorAll('style, script, meta, title, o\\:p').forEach((n) => n.remove())
  const out: string[] = []
  let structured = false
  const text = (n: Element) => (n.textContent ?? '').replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').trim()
  const bold = (n: Element) => {
    const t = text(n)
    if (!t) return false
    // Every visible run is bold (Docs: font-weight:700 spans; Word: <b>/<strong>).
    const runs = [...n.querySelectorAll('span, b, strong')].filter((r) => r.children.length === 0 && text(r))
    if (!runs.length) return false
    return runs.every((r) => r.closest('b, strong') && !/font-weight:\s*(normal|400)/.test(r.getAttribute('style') ?? '') || /font-weight:\s*(700|bold|600)/.test(r.getAttribute('style') ?? ''))
  }
  const walk = (node: Element, depth: number) => {
    for (const el of [...node.children]) {
      const tag = el.tagName.toLowerCase()
      if (/^h[1-6]$/.test(tag)) {
        const t = text(el)
        if (t) out.push('', '## ' + t)
        structured = true
      } else if (tag === 'ul' || tag === 'ol') {
        structured = true
        let n = 0
        for (const li of [...el.children].filter((c) => c.tagName.toLowerCase() === 'li')) {
          n++
          const own = [...li.childNodes].filter((c) => !(c instanceof Element && /^(ul|ol)$/i.test(c.tagName))).map((c) => (c.textContent ?? '')).join('').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()
          if (own) out.push('  '.repeat(depth) + (tag === 'ol' ? `${n}. ` : '- ') + own)
          for (const sub of [...li.children].filter((c) => /^(ul|ol)$/i.test(c.tagName))) walk({ children: [sub] } as unknown as Element, depth + 1)
        }
      } else if (tag === 'p' || tag === 'div') {
        if (el.querySelector('p, div, ul, ol, h1, h2, h3, h4, h5, h6')) walk(el, depth)
        else {
          const t = text(el)
          if (!t) out.push('')
          else if (bold(el) && t.length <= 90) { out.push('**' + t + '**'); structured = true }
          else out.push(t)
        }
      } else if (tag === 'br') out.push('')
      else if (el.children.length) walk(el, depth)
      else if (text(el)) out.push(text(el))
    }
  }
  walk(doc.body, 0)
  if (!structured) return null
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}
