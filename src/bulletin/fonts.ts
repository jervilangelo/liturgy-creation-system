import charisRegular from './fonts/CharisSIL-Regular.ttf?url'
import charisBold from './fonts/CharisSIL-Bold.ttf?url'
import charisItalic from './fonts/CharisSIL-Italic.ttf?url'
import charisBoldItalic from './fonts/CharisSIL-BoldItalic.ttf?url'
import arimoRegular from './fonts/Arimo.ttf?url'
import { approximate, type Measure, type Variant } from './layout'

/**
 * Charis SIL (SIL Open Font License) and Arimo (OFL), the bulletin's own fonts, loaded only by
 * the Bulletin module. The editor draws with them, and text is measured with the same font files
 * the PDF embeds, so line breaks match between screen and print. Arimo has no bold or italic
 * here; those requests use Arimo Regular.
 */
export const FILES = {
  'charis-0-0': charisRegular,
  'charis-1-0': charisBold,
  'charis-0-1': charisItalic,
  'charis-1-1': charisBoldItalic,
  arimo: arimoRegular,
} as const
export type FontKey = keyof typeof FILES
export const fontKey = (v: Variant): FontKey => (v.font === 'arimo' ? 'arimo' : (`charis-${+v.bold}-${+v.italic}` as FontKey))
export const CSS_FAMILY = { charis: 'Bulletin Charis', arimo: 'Bulletin Arimo' } as const

export interface Fonts {
  bytes: Record<FontKey, ArrayBuffer>
  measure: Measure
}

let loading: Promise<Fonts> | null = null
let loaded: Fonts | null = null

/** The fonts if they are already loaded this session, so a reopened editor need not wait. */
export const loadedFonts = () => loaded

/** Loads, registers and prepares measurement once per session. Never falls back to Georgia or Times. */
export function loadFonts(): Promise<Fonts> {
  loading ??= (async () => {
    const entries = await Promise.all(
      (Object.keys(FILES) as FontKey[]).map(async (k) => {
        const res = await fetch(FILES[k])
        if (!res.ok) throw new Error('Could not load the bulletin fonts.')
        return [k, await res.arrayBuffer()] as const
      }),
    )
    const bytes = Object.fromEntries(entries) as Record<FontKey, ArrayBuffer>
    for (const [k, buf] of entries) {
      const [family, bold, italic] = k === 'arimo' ? ['arimo', '0', '0'] : k.split('-')
      const face = new FontFace(CSS_FAMILY[family as 'charis' | 'arimo'], buf.slice(0), {
        weight: bold === '1' ? '700' : '400',
        style: italic === '1' ? 'italic' : 'normal',
      })
      document.fonts.add(await face.load())
    }
    // Measure with pdf-lib's view of the same files: identical widths to the exported PDF.
    const { PDFDocument } = await import('pdf-lib')
    const fontkit = (await import('@pdf-lib/fontkit')).default
    const pdf = await PDFDocument.create()
    pdf.registerFontkit(fontkit)
    const embedded = Object.fromEntries(
      await Promise.all(entries.map(async ([k, buf]) => [k, await pdf.embedFont(buf.slice(0), { subset: false })] as const)),
    )
    const cache = new Map<string, number>()
    const measure: Measure = (text, v, size) => {
      const key = fontKey(v) + '\u0000' + text
      let unit = cache.get(key)
      if (unit === undefined) {
        try {
          unit = embedded[fontKey(v)].widthOfTextAtSize(text, 1000) / 1000
        } catch {
          unit = approximate(text, v, 1)
        }
        if (cache.size > 20000) cache.clear()
        cache.set(key, unit)
      }
      return unit * size
    }
    return (loaded = { bytes, measure })
  })()
  loading.catch(() => (loading = null))
  return loading
}
