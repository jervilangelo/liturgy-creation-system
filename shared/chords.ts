/**
 * Chord sheet library: the files in the shared Google Drive chord folder, grouped into
 * sheets and matched to SongList titles. Shared by the server (duplicate checks) and the app.
 */

/** Types the viewer can show. Most of the existing library is scanned JPEGs, not PDFs. */
export const CHORD_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const
export const MAX_CHORD_PDF = 15 * 1024 * 1024

export interface ChordFile {
  id: string
  name: string
  mimeType: string
  createdTime: string
  modifiedTime: string
  size: number | null
  /** Subfolder path inside the chord folder; '' for the folder itself. */
  folder: string
}

export interface ChordSheet {
  /** The first file's ID: stable while that file exists, and what a saved link stores. */
  id: string
  name: string
  kind: 'pdf' | 'image'
  /** In page order: one PDF, or the parts of one song uploaded together ("Title", "Title(1)"…). */
  files: ChordFile[]
  modifiedTime: string
  folder: string
  /** Only this one file of a multi-file sheet, chosen when the parts are really versions. */
  single?: boolean
}

export type MatchTier = 'linked' | 'exact' | 'close'

export const driveFileUrl = (id: string) => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`
export const isDriveId = (id: unknown): id is string => typeof id === 'string' && /^[-\w]{10,200}$/.test(id)

const EXTENSION = /\.(pdf|jpe?g|png|webp|gif)\s*$/i
/** "Amazing Grace(1).pdf" → ["Amazing Grace", 1]: Drive's suffix for a second file of the same name. */
function namePart(name: string): [string, number] {
  const base = name.replace(EXTENSION, '').trim()
  const part = /^(.*\S)\s*\((\d{1,2})\)$/.exec(base)
  return part ? [part[1], Number(part[2])] : [base, 0]
}

/**
 * Exact comparable form of a title or file name: case, punctuation, hyphens, underscores,
 * spacing and the extension don't matter. "Be-Thou-My-Vision.pdf" → "be thou my vision".
 */
export function chordKey(name: string): string {
  return name
    .normalize('NFKC')
    .replace(EXTENSION, '')
    .toLowerCase()
    .replace(/['‘’ʼ`´�]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

const QUALIFIER =
  / (?:chord chart|chord sheet|chords?|charts?|lead sheet|lyrics|guitar|piano|ukulele|capo \d+|key of [a-g](?: sharp| flat|b)?|key [a-g](?: sharp| flat|b)?|in [a-g](?: sharp| flat|b)?|[a-g]|final|revised|updated|copy|v\d+)$/

/**
 * Looser form for a second pass: drops bracketed notes, " - Key C" style suffixes,
 * "Copy of", and trailing words like "Chords", "C guitar" or "Key of D". Spaces removed,
 * so "Nothingless" still meets "Nothing Less".
 */
export function looseChordKey(name: string): string {
  let key = chordKey(
    name
      .normalize('NFKC')
      .replace(EXTENSION, '')
      .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
      .replace(/\s[-–—]\s.*$/, ' ')
      .replace(/^\s*copy of\s+/i, ''),
  )
  for (let previous = ''; previous !== key && key.includes(' '); ) {
    previous = key
    key = key.replace(QUALIFIER, '')
  }
  return key.replace(/ /g, '')
}

function similarity(a: string, b: string): number {
  if (!a || !b) return 0
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return 1 - row[b.length] / Math.max(a.length, b.length)
}

/** Manila calendar day, so scans uploaded in one sitting count as one sheet. */
const uploadDay = (iso: string) => new Date(Date.parse(iso) + 8 * 3_600_000).toISOString().slice(0, 10)

const byUpload = (a: ChordFile, b: ChordFile) =>
  a.createdTime.localeCompare(b.createdTime) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)

/**
 * Files of one kind with the same name in the same folder, uploaded the same day, are the
 * pages of one sheet: "Amazing Grace.pdf" then "Amazing Grace(1).pdf", or same-named scans.
 * The same name uploaded another day is another version.
 */
export function groupSheets(files: ChordFile[]): ChordSheet[] {
  const groups = new Map<string, ChordFile[]>()
  for (const file of files) {
    if (!(CHORD_TYPES as readonly string[]).includes(file.mimeType)) continue
    const kind = file.mimeType === 'application/pdf' ? 'pdf' : 'img'
    const id = [kind, file.folder, chordKey(namePart(file.name)[0]), uploadDay(file.createdTime)].join('\n')
    groups.set(id, [...(groups.get(id) ?? []), file])
  }
  return [...groups.values()]
    .map((pages) => {
      pages.sort((a, b) => namePart(a.name)[1] - namePart(b.name)[1] || byUpload(a, b))
      const first = pages[0]
      return {
        id: first.id,
        name: namePart(first.name)[0],
        kind: first.mimeType === 'application/pdf' ? ('pdf' as const) : ('image' as const),
        files: pages,
        modifiedTime: pages.reduce((m, p) => (p.modifiedTime > m ? p.modifiedTime : m), first.modifiedTime),
        folder: first.folder,
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) || b.modifiedTime.localeCompare(a.modifiedTime))
}

/** PDFs first, then the most recently changed. */
const preferred = (a: ChordSheet, b: ChordSheet) =>
  Number(b.kind === 'pdf') - Number(a.kind === 'pdf') || b.modifiedTime.localeCompare(a.modifiedTime)

/** One file of a multi-file sheet on its own. */
export function partSheet(sheet: ChordSheet, file: ChordFile): ChordSheet {
  return { ...sheet, id: file.id, name: file.name.replace(EXTENSION, '').trim(), files: [file], modifiedTime: file.modifiedTime, single: true }
}

/** Each sheet, followed by its files one by one when it has several. */
const withParts = (sheets: ChordSheet[]) =>
  sheets.flatMap((s) => (s.files.length > 1 && !s.single ? [s, ...s.files.map((f) => partSheet(s, f))] : [s]))

/** A sheet's exact files and their versions; changes only when its content in Drive does. */
export const sheetVersion = (sheet: ChordSheet) => sheet.files.map((f) => f.id + '@' + f.modifiedTime).join(' ')

export const sameSheet = (a?: ChordSheet, b?: ChordSheet) => !!a && !!b && a.id === b.id && !!a.single === !!b.single

export interface ChordIndex {
  sheets: ChordSheet[]
  byFile: Map<string, ChordSheet>
  exact: Map<string, ChordSheet[]>
  loose: Map<string, ChordSheet[]>
}

export function indexSheets(sheets: ChordSheet[]): ChordIndex {
  const index: ChordIndex = { sheets, byFile: new Map(), exact: new Map(), loose: new Map() }
  const add = (map: Map<string, ChordSheet[]>, key: string, sheet: ChordSheet) =>
    key && map.set(key, [...(map.get(key) ?? []), sheet])
  for (const sheet of sheets) {
    for (const file of sheet.files) index.byFile.set(file.id, sheet)
    add(index.exact, chordKey(sheet.name), sheet)
    add(index.loose, looseChordKey(sheet.name), sheet)
  }
  return index
}

/**
 * Candidate sheets for a title, best tier only: exact normalized names first, then loose
 * names, then near spellings. The first candidate is the default; the rest are alternatives.
 */
export function findCandidates(index: ChordIndex, title: string): { tier: Exclude<MatchTier, 'linked'>; sheets: ChordSheet[] } | null {
  const exact = index.exact.get(chordKey(title))
  if (exact) return { tier: 'exact', sheets: [...exact].sort(preferred) }
  const key = looseChordKey(title)
  if (key.length < 3) return null
  const loose = index.loose.get(key)
  if (loose) return { tier: 'close', sheets: [...loose].sort(preferred) }
  if (key.length < 8) return null
  const pick = (near: { sheet: ChordSheet; score: number }[]) => {
    near.sort((a, b) => b.score - a.score || preferred(a.sheet, b.sheet))
    return { tier: 'close' as const, sheets: near.map((n) => n.sheet) }
  }
  // Near spellings: "Saviour" for "Savior", "Halleluja" for "Hallelujah".
  const near: { sheet: ChordSheet; score: number }[] = []
  for (const [other, sheets] of index.loose) {
    if (Math.abs(other.length - key.length) > key.length * 0.12 + 1) continue
    const score = similarity(key, other)
    if (score >= 0.88) for (const sheet of sheets) near.push({ sheet, score })
  }
  if (near.length) return pick(near)
  // A shortened title: "It Is Well" for "It Is Well With My Soul". Two words at least.
  const words = chordKey(title)
  for (const [other, sheets] of index.exact)
    if (other.includes(' ') && other.length >= 8 && words.startsWith(other + ' '))
      for (const sheet of sheets) near.push({ sheet, score: other.length / words.length })
  return near.length ? pick(near) : null
}

export interface Resolved {
  sheet: ChordSheet
  tier: MatchTier
  options: ChordSheet[]
}

export interface SavedLink {
  file: string
  single: boolean
}

/**
 * The sheet to show for a song. A remembered link wins while its file is still in the folder;
 * a link to a deleted file falls back to name matching. Options list every candidate, with
 * the files of multi-file sheets also offered one by one.
 */
export function resolveSheet(index: ChordIndex, title: string, link?: SavedLink | null): Resolved | null {
  const found = findCandidates(index, title)
  const group = link ? index.byFile.get(link.file) : undefined
  const file = group?.files.find((f) => f.id === link!.file)
  const linked = group && file && (link!.single && group.files.length > 1 ? partSheet(group, file) : group)
  const options = withParts(linked && !found?.sheets.includes(group!) ? [group!, ...(found?.sheets ?? [])] : (found?.sheets ?? []))
  if (linked) return { sheet: linked, tier: 'linked', options }
  if (!found) return null
  return { sheet: options[0], tier: found.tier, options }
}

/** Library totals: sheets found, and how many of them belong to a SongList song. */
export function libraryCounts(index: ChordIndex, titles: string[], links: Iterable<string>) {
  const matched = new Set<ChordSheet>()
  for (const id of links) {
    const sheet = index.byFile.get(id)
    if (sheet) matched.add(sheet)
  }
  for (const title of titles) for (const sheet of findCandidates(index, title)?.sheets ?? []) matched.add(sheet)
  return { detected: index.sheets.length, matched: matched.size, unmatched: index.sheets.length - matched.size }
}
