import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Copy, Lock, Plus, Trash2 } from 'lucide-react'
import type { Measure } from './layout'
import { checkScripture, lyricsParagraphs, parseVerses, scriptureParagraphs } from './content'
import { bookletInfo, padBooklet } from './imposition'
import { plain, textOf, uid, type BulletinDoc, type Element, type Page, type TextElement } from './model'
import { PageSvg } from './PageSvg'
import { lyricsLibrary, type SavedLyrics } from './repository'
import { newPage, type BulletinContent } from './templates'
import { BASELINE } from './layout'
import { fetchPassage } from '../services/scripture'

import type { Tab } from './tabs'

const VARIABLES: [string, string][] = [
  ['serviceDate', 'Service Date'],
  ['preacher', 'Preacher'],
  ['serviceLeader', 'Service Leader'],
  ['musicLead', 'Music Leader'],
  ['scriptureReader', 'Scripture Reader'],
  ['song1', 'Preparatory Song'],
  ['song2', 'Congregational Singing 1'],
  ['song3', 'Congregational Singing 2'],
  ['song4', 'Confession Song'],
  ['song5', 'Thanksgiving Song'],
  ['song6', 'Song before Sermon'],
  ['song7', 'Response Song'],
  ['sermon', 'Sermon Passage'],
  ['congregationalReading', 'Congregational Reading'],
  ['cppSong1', 'CPP Song 1'],
  ['cppSong2', 'CPP Song 2'],
]

export interface SidebarProps {
  tab: Tab
  doc: BulletinDoc
  pageIndex: number
  setPageIndex: (i: number) => void
  numbers: Map<string, number>
  where: Map<string, number>
  measure: Measure
  selected: string | null
  setSelected: (id: string | null) => void
  content: BulletinContent | null
  onDoc: (doc: BulletinDoc, group?: string) => void
  addElement: (e: Element) => void
  notify: (m: string, error?: boolean) => void
  onReset: () => void
  onPrevious: () => void
  onSaveDefaults: () => void
}

const textBox = (value: string, size: number, o: Partial<TextElement['style']> = {}, name = 'Text'): TextElement => ({
  id: uid(),
  type: 'text',
  x: 120,
  y: 300,
  w: 600,
  h: size * 1.3 * Math.max(1, value.split('\n').length),
  paragraphs: plain(value),
  style: { font: 'charis', size, color: '#000000', align: 'left', lineHeight: 1.2, paraSpacing: 0, letterSpacing: 0, columns: 1, columnGap: 24, fit: 'manual', minSize: 12, ...o },
  name,
})

export function Sidebar(p: SidebarProps) {
  const page = p.doc.pages[p.pageIndex]
  const setPage = (next: Page, group?: string) => p.onDoc({ ...p.doc, pages: p.doc.pages.map((x) => (x.id === next.id ? next : x)) }, group)
  const info = bookletInfo(p.doc)

  if (p.tab === 'pages') {
    const movable = (i: number) => p.doc.pages[i].role === 'interior'
    const move = (i: number, d: number) => {
      const j = i + d
      if (!movable(i) || !movable(j)) return
      const pages = [...p.doc.pages]
      ;[pages[i], pages[j]] = [pages[j], pages[i]]
      p.onDoc({ ...p.doc, pages })
      p.setPageIndex(j)
    }
    const add = (kind: Parameters<typeof newPage>[0]) => {
      const pages = [...p.doc.pages]
      const at = Math.min(Math.max(1, p.pageIndex + 1), pages.length - (pages.at(-1)?.role === 'back' ? 1 : 0))
      pages.splice(at, 0, newPage(kind))
      p.onDoc({ ...p.doc, pages })
      p.setPageIndex(at)
    }
    return (
      <div className="side-body">
        <ol className="thumbs">
          {p.doc.pages.map((pg, i) => (
            <li key={pg.id}>
              <button type="button" className="thumb" aria-current={i === p.pageIndex || undefined} onClick={() => p.setPageIndex(i)}>
                <PageSvg page={pg} size={p.doc.pageSize} number={p.numbers.get(pg.id)} measure={p.measure} where={p.where} />
                <span>{pg.role === 'front' ? 'Front cover' : pg.role === 'back' ? 'Back cover' : pg.role === 'insert' ? pg.name : `${p.numbers.get(pg.id)} · ${pg.name}`}</span>
              </button>
            </li>
          ))}
        </ol>
        {p.doc.imposition === 'booklet' && (
          <>
            <div className="side-actions">
              <button type="button" onClick={() => move(p.pageIndex, -1)} disabled={!movable(p.pageIndex) || !movable(p.pageIndex - 1)} title="Move earlier" aria-label="Move page earlier">
                <ArrowUp size={15} />
              </button>
              <button type="button" onClick={() => move(p.pageIndex, 1)} disabled={!movable(p.pageIndex) || !movable(p.pageIndex + 1)} title="Move later" aria-label="Move page later">
                <ArrowDown size={15} />
              </button>
              <button
                type="button"
                disabled={!movable(p.pageIndex)}
                onClick={() => {
                  const copy: Page = { ...page, id: uid('p'), name: page.name + ' (copy)', content: undefined, elements: page.elements.map((e) => ({ ...e, id: uid() })) }
                  const pages = [...p.doc.pages]
                  pages.splice(p.pageIndex + 1, 0, copy)
                  p.onDoc({ ...p.doc, pages })
                }}
                title="Duplicate page"
                aria-label="Duplicate page"
              >
                <Copy size={15} />
              </button>
              <button
                type="button"
                disabled={!movable(p.pageIndex)}
                onClick={() => {
                  if (!confirm(`Delete “${page.name}”? Undo brings it back.`)) return
                  p.onDoc({ ...p.doc, pages: p.doc.pages.filter((x) => x.id !== page.id) })
                  p.setPageIndex(Math.max(0, p.pageIndex - 1))
                }}
                title="Delete page"
                aria-label="Delete page"
              >
                <Trash2 size={15} />
              </button>
            </div>
            <div className="side-add">
              <span>Add after this page</span>
              {(['blank', 'notes', 'lyrics', 'scripture'] as const).map((k) => (
                <button key={k} type="button" onClick={() => add(k)}>
                  <Plus size={13} aria-hidden="true" /> {k === 'blank' ? 'Blank' : k === 'notes' ? 'Notes' : k === 'lyrics' ? 'Lyrics' : 'Scripture'}
                </button>
              ))}
            </div>
            <dl className="booklet-info">
              <dt>Pages</dt>
              <dd>{info.logical} (10 numbered)</dd>
              <dt>Print sheets</dt>
              <dd>
                {info.imposedPages} sides · {info.sheets} sheets duplex
              </dd>
              {info.blanksNeeded > 0 && (
                <>
                  <dt className="is-warn">Needs</dt>
                  <dd className="is-warn">
                    {info.blanksNeeded} blank page{info.blanksNeeded > 1 ? 's' : ''}{' '}
                    <button type="button" onClick={() => p.onDoc(padBooklet(p.doc))}>
                      Add
                    </button>
                  </dd>
                </>
              )}
            </dl>
          </>
        )}
      </div>
    )
  }

  if (p.tab === 'text')
    return (
      <div className="side-body side-list">
        <button type="button" onClick={() => p.addElement(textBox('Heading', 26, { bold: true, align: 'center' }, 'Heading'))}>
          <strong>Add a heading</strong>
        </button>
        <button type="button" onClick={() => p.addElement(textBox('Add your text here.', 20, {}, 'Paragraph'))}>Add a paragraph</button>
        <button type="button" onClick={() => p.addElement(textBox('Text', 18, {}, 'Text box'))}>Add a text box</button>
        <button type="button" onClick={() => p.addElement({ ...textBox('Verse 1\n', 26, { align: 'center', lineHeight: 0.945, fit: 'auto', minSize: 16 }, 'Lyrics'), h: 600 })}>
          Add a lyric block
        </button>
        <p className="prop-note">Double-click any text on the page to edit it in place.</p>
      </div>
    )

  if (p.tab === 'lyrics') return <LyricsTab {...p} setPage={setPage} />
  if (p.tab === 'scripture') return <ScriptureTab {...p} setPage={setPage} />

  if (p.tab === 'variables')
    return (
      <div className="side-body side-list">
        <p className="prop-note">Insert a linked value: it stays in step with Liturgy Planning until you edit it.</p>
        {VARIABLES.map(([key, label]) => {
          const value = key === 'serviceDate' ? (p.content ? `The Lord’s Day, ${p.content.dateText}` : '') : (p.content?.values[key] ?? '')
          return (
            <button
              key={key}
              type="button"
              disabled={!value}
              onClick={() => {
                const e = textBox(value, 19.5, { italic: key !== 'serviceDate' }, label)
                p.addElement({ ...e, y: 400 - BASELINE * 19.5, bind: { key, source: value } })
              }}
            >
              <span>{label}</span>
              <small>{value || 'Not in the liturgy'}</small>
            </button>
          )
        })}
      </div>
    )

  if (p.tab === 'images')
    return (
      <div className="side-body side-list">
        {(
          [
            ['logo', 'ECC Manila logo', 125, 125],
            ['instapay', 'Giving QR code', 174, 174],
            ['newcomer', 'New Comer QR code', 167, 167],
          ] as const
        ).map(([src, name, w, h]) => (
          <button key={src} type="button" onClick={() => p.addElement({ id: uid(), type: 'image', src, x: 120, y: 200, w, h, name })}>
            {name}
          </button>
        ))}
        <label className="side-upload">
          Upload an image
          <input
            type="file"
            accept="image/png,image/jpeg"
            onChange={(ev) => {
              const f = ev.target.files?.[0]
              ev.target.value = ''
              if (!f) return
              if (f.size > 4 * 1024 * 1024) return p.notify('Choose a PNG or JPEG up to 4 MB.', true)
              const r = new FileReader()
              r.onload = () => {
                const img = new Image()
                img.onload = () => {
                  const w = Math.min(400, img.width)
                  p.addElement({ id: uid(), type: 'image', src: String(r.result), x: 120, y: 200, w, h: (w * img.height) / img.width, name: f.name })
                }
                img.src = String(r.result)
              }
              r.readAsDataURL(f)
            }}
          />
        </label>
      </div>
    )

  if (p.tab === 'shapes')
    return (
      <div className="side-body side-list">
        <button type="button" onClick={() => p.addElement({ id: uid(), type: 'line', x: 67, y: 400, w: 694, h: 0, stroke: '#000000', width: 0.75, name: 'Line' })}>Horizontal line</button>
        <button type="button" onClick={() => p.addElement({ id: uid(), type: 'line', x: 420, y: 300, w: 0, h: 200, stroke: '#000000', width: 0.75, name: 'Vertical line' })}>Vertical line</button>
        <button type="button" onClick={() => p.addElement({ id: uid(), type: 'rect', x: 120, y: 300, w: 300, h: 150, fill: 'none', stroke: '#000000', strokeWidth: 1, name: 'Rectangle' })}>Rectangle</button>
        <button type="button" onClick={() => p.addElement({ id: uid(), type: 'rules', x: 49, y: 170, w: 743, h: 600, spacing: 33.6, stroke: '#c0c0c0', width: 0.75, name: 'Writing lines' })}>Writing lines</button>
      </div>
    )

  if (p.tab === 'layers')
    return (
      <div className="side-body">
        <ol className="layers">
          {[...page.elements].reverse().map((e) => (
            <li key={e.id}>
              <button type="button" aria-current={e.id === p.selected || undefined} onClick={() => p.setSelected(e.id)}>
                <span>{e.type === 'text' ? textOf(e).split('\n')[0].slice(0, 40) || e.name || 'Text' : (e.name ?? e.type)}</span>
                {e.locked && <Lock size={12} aria-label="Locked" />}
              </button>
            </li>
          ))}
        </ol>
      </div>
    )

  return (
    <div className="side-body side-list">
      <button type="button" onClick={p.onPrevious}>
        Start from a previous bulletin
      </button>
      <button type="button" onClick={p.onReset}>
        Reset bulletin to the original template
      </button>
      {p.doc.templateId === 'ordinary' && (
        <button type="button" onClick={p.onSaveDefaults}>
          Save back cover and cover text as defaults
        </button>
      )}
      <p className="prop-note">Defaults apply to bulletins created from now on. Saved bulletins never change.</p>
    </div>
  )
}

function LyricsTab(p: SidebarProps & { setPage: (pg: Page, g?: string) => void }) {
  const songPages = p.doc.pages
    .map((pg, i) => ({ pg, i, title: pg.elements.find((e): e is TextElement => e.type === 'text' && !!e.bind?.key.startsWith('title:')), lyrics: pg.elements.find((e): e is TextElement => e.type === 'text' && !!e.bind?.key.startsWith('lyrics:')) }))
    .filter((x) => x.lyrics)
  const current = songPages.find((x) => x.i === p.pageIndex)
  const title = current?.title ? textOf(current.title) : ''
  const [saved, setSaved] = useState<SavedLyrics[]>([])
  useEffect(() => {
    let live = true
    if (!title) return
    lyricsLibrary
      .find(title)
      .then((r) => live && setSaved(r))
      .catch(() => live && setSaved([]))
    return () => {
      live = false
    }
  }, [title])
  return (
    <div className="side-body side-list">
      {songPages.map(({ pg, i, title, lyrics }) => (
        <button
          key={pg.id}
          type="button"
          aria-current={i === p.pageIndex || undefined}
          onClick={() => {
            p.setPageIndex(i)
            p.setSelected(lyrics!.id)
          }}
        >
          <span>{(title && textOf(title)) || pg.name}</span>
          <small>{lyrics && textOf(lyrics).trim() ? (lyrics.bind?.overridden ? 'Edited for this bulletin' : 'Lyrics in place') : 'No lyrics yet'}</small>
        </button>
      ))}
      {current && title && (
        <section className="prop-group">
          <h3>Saved lyrics for “{title}”</h3>
          {saved.length ? (
            saved.map((s) => (
              <button
                key={s.arrangement}
                type="button"
                onClick={() =>
                  p.setPage({
                    ...current.pg,
                    elements: current.pg.elements.map((e) =>
                      e.id === current.lyrics!.id ? { ...current.lyrics!, paragraphs: lyricsParagraphs(s.lyrics), bind: { key: current.lyrics!.bind!.key, source: s.lyrics } } : e,
                    ),
                  })
                }
              >
                <span>{s.arrangement || 'Standard'}</span>
                <small>Use in this bulletin</small>
              </button>
            ))
          ) : (
            <p className="prop-note">None saved yet. Select the lyrics on the page to paste them, then save them to the library.</p>
          )}
        </section>
      )}
    </div>
  )
}

function ScriptureTab(p: SidebarProps & { setPage: (pg: Page, g?: string) => void }) {
  const at = p.doc.pages.findIndex((pg) => pg.elements.some((e) => e.type === 'text' && e.bind?.key === 'scripture'))
  const page = p.doc.pages[at]
  const refEl = page?.elements.find((e): e is TextElement => e.type === 'text' && e.bind?.key === 'readingRef')
  const body = page?.elements.find((e): e is TextElement => e.type === 'text' && e.bind?.key === 'scripture')
  const [reference, setReference] = useState(() => p.content?.values.congregationalReading ?? '')
  const [busy, setBusy] = useState(false)
  if (!page || !body) return <div className="side-body"><p className="prop-note">This bulletin has no Scripture reading page.</p></div>
  const verses = parseVerses(body.paragraphs.map((x) => x.runs.map((r) => (r.sup ? `[${r.text}]` : r.text)).join('')).join(' '))
  const shown = refEl ? textOf(refEl).replace(/\s*\([^)]*\)\s*$/, '') : ''
  const problem = shown && verses.length ? checkScripture(shown, verses) : null
  return (
    <div className="side-body side-list">
      <label className="prop-field">
        <span>Reference</span>
        <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. Matthew 7:1-11" />
      </label>
      <button
        type="button"
        disabled={!reference.trim() || busy}
        onClick={async () => {
          setBusy(true)
          try {
            const passage = await fetchPassage(reference)
            const v = parseVerses(passage.text)
            const paras = scriptureParagraphs(v)
            const refText = `${reference} (${passage.edition ?? 'ESV'})`
            p.setPage({
              ...page,
              elements: page.elements.map((e) =>
                e.id === body.id
                  ? { ...body, paragraphs: paras, bind: { key: 'scripture', source: paras.map((x) => x.runs.map((r) => r.text).join('')).join('\n') } }
                  : refEl && e.id === refEl.id
                    ? { ...refEl, paragraphs: plain(refText), bind: { key: 'readingRef', source: refText } }
                    : e,
              ),
            })
            p.setPageIndex(at)
            const issue = checkScripture(reference, v)
            p.notify(issue ?? `Loaded ${reference} (${passage.edition ?? 'ESV'}).`, !!issue)
          } catch (e) {
            p.notify((e as Error).message || 'Could not load the passage.', true)
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy ? 'Loading…' : 'Load passage into the reading page'}
      </button>
      <p className={'prop-note' + (problem ? ' is-error' : '')}>{problem ?? (verses.length ? `Verses ${verses[0].n}–${verses.at(-1)!.n} match ${shown || 'the reference'}.` : 'No verses yet.')}</p>
      <p className="prop-note">Text from the ESV API, used for this church bulletin with the (ESV) mark. Check reproduction terms before reusing it elsewhere.</p>
    </div>
  )
}
