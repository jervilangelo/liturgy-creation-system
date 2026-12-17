import { useState } from 'react'
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Copy, ExternalLink, Italic, Lock, RotateCcw, Trash2, Underline, Unlock } from 'lucide-react'
import { lyricsParagraphs, parseVerses, scriptureParagraphs, type Emphasis } from './content'
import { markEdited, restoreSource } from './bindings'
import { FONTS, FONT_LABEL, textOf, type Align, type Element, type Fit, type TextElement, type TextStyle } from './model'
import { lyricsLibrary } from './repository'

const num = (v: string, fallback: number) => (Number.isFinite(+v) && v !== '' ? +v : fallback)

function Field({ label, value, step = 1, min, onChange }: { label: string; value: number; step?: number; min?: number; onChange: (n: number) => void }) {
  return (
    <label className="prop-field">
      <span>{label}</span>
      <input type="number" value={Math.round(value * 100) / 100} step={step} min={min} onChange={(e) => onChange(num(e.target.value, value))} />
    </label>
  )
}

/** Lyrics as plain lines: headings (Verse 1, Chorus…) turn bold, blank lines keep stanza gaps. */
function LyricsEditor({ e, title, lyricsUrl, onChange, notify }: { e: TextElement; title: string; lyricsUrl?: string | null; onChange: (e: TextElement) => void; notify: (m: string, error?: boolean) => void }) {
  const [draft, setDraft] = useState(() => textOf(e))
  const [arrangement, setArrangement] = useState('')
  const [saving, setSaving] = useState(false)
  return (
    <section className="prop-group">
      <h3>Lyrics</h3>
      <textarea className="lyrics-editor" value={draft} rows={12} onChange={(ev) => setDraft(ev.target.value)} placeholder="Paste or type the lyrics. Lines such as “Verse 1” or “Chorus” become headings." />
      <div className="prop-row">
        <button type="button" className="prop-btn is-primary" onClick={() => onChange(markEdited({ ...e, paragraphs: lyricsParagraphs(draft) }))}>
          Use in this bulletin
        </button>
        <label className="prop-file">
          Import .txt
          <input
            type="file"
            accept=".txt,text/plain"
            onChange={async (ev) => {
              const f = ev.target.files?.[0]
              ev.target.value = ''
              if (f) setDraft(await f.text())
            }}
          />
        </label>
        {lyricsUrl && (
          <a className="prop-btn" href={lyricsUrl} target="_blank" rel="noopener noreferrer">
            Lyrics link <ExternalLink size={13} aria-hidden="true" />
          </a>
        )}
      </div>
      <p className="prop-note">This changes this bulletin only. To reuse the lyrics on future Sundays, save them to the library.</p>
      <div className="prop-row">
        <input className="prop-input" placeholder="Arrangement (optional)" value={arrangement} onChange={(ev) => setArrangement(ev.target.value)} />
        <button
          type="button"
          className="prop-btn"
          disabled={!title.trim() || !draft.trim() || saving}
          onClick={async () => {
            setSaving(true)
            try {
              await lyricsLibrary.save({ title, arrangement: arrangement.trim(), lyrics: draft, attribution: '', copyright: '', updatedAt: null })
              notify(`Saved “${title}” to the lyrics library.`)
            } catch (err) {
              notify((err as Error).message || 'Could not save the lyrics.', true)
            } finally {
              setSaving(false)
            }
          }}
        >
          Save to library
        </button>
      </div>
    </section>
  )
}

export function Properties({
  element,
  songTitle,
  lyricsUrl,
  onChange,
  onDelete,
  onDuplicate,
  onLayer,
  notify,
}: {
  element: Element
  songTitle: string
  lyricsUrl?: string | null
  onChange: (e: Element, group?: string) => void
  onDelete: () => void
  onDuplicate: () => void
  onLayer: (dir: 1 | -1) => void
  notify: (m: string, error?: boolean) => void
}) {
  const e = element
  const style = (patch: Partial<TextStyle>) => e.type === 'text' && onChange({ ...e, style: { ...e.style, ...patch } }, 'style:' + e.id)
  /** Bold/italic/underline across the whole box: set on every run, or clear when all have it. */
  const toggleRun = (k: 'bold' | 'italic' | 'underline') => {
    if (e.type !== 'text') return
    const all = e.paragraphs.every((p) => p.runs.every((r) => r[k] ?? (k !== 'underline' && e.style[k])))
    onChange({ ...e, style: { ...e.style, ...(k !== 'underline' && { [k]: !all }) }, paragraphs: e.paragraphs.map((p) => ({ ...p, runs: p.runs.map((r) => ({ ...r, [k]: !all })) })) })
  }
  return (
    <div className="props">
      <header>
        <h2>{e.name ?? { text: 'Text', image: 'Image', line: 'Line', rect: 'Shape', rules: 'Writing lines' }[e.type]}</h2>
        <div className="prop-row">
          <button type="button" className="icon-btn" title={e.locked ? 'Unlock' : 'Lock'} aria-label={e.locked ? 'Unlock' : 'Lock'} onClick={() => onChange({ ...e, locked: !e.locked })}>
            {e.locked ? <Lock size={15} /> : <Unlock size={15} />}
          </button>
          <button type="button" className="icon-btn" title="Duplicate (Ctrl+D)" aria-label="Duplicate" onClick={onDuplicate}>
            <Copy size={15} />
          </button>
          <button type="button" className="icon-btn" title="Delete" aria-label="Delete" onClick={onDelete} disabled={e.locked}>
            <Trash2 size={15} />
          </button>
        </div>
      </header>
      {e.locked && <p className="prop-note">Locked to prevent accidental moves. Unlock to move or resize; text can still be edited.</p>}

      {e.type === 'text' && e.bind && !e.bind.key.startsWith('pageref:') && (
        <section className="prop-group">
          <h3>From Liturgy Planning</h3>
          <p className="prop-source">{e.bind.source || 'Empty in the liturgy'}</p>
          {e.bind.overridden ? (
            <div className="prop-row">
              <span className="prop-badge">Edited here</span>
              <button type="button" className="prop-btn" onClick={() => onChange(restoreSource(e))}>
                <RotateCcw size={13} aria-hidden="true" /> Restore
              </button>
            </div>
          ) : (
            <p className="prop-note">Linked: Refresh from Liturgy keeps it up to date.</p>
          )}
        </section>
      )}
      {e.type === 'text' && e.bind?.key.startsWith('pageref:') && (
        <p className="prop-note">{e.bind.overridden ? 'Typed page number: it no longer follows its page.' : 'Page number follows its page automatically.'}</p>
      )}

      {e.type === 'text' && e.bind?.key.startsWith('lyrics:') && (
        <LyricsEditor key={e.id + textOf(e).length} e={e} title={songTitle} lyricsUrl={lyricsUrl} onChange={(x) => onChange(x)} notify={notify} />
      )}
      {e.type === 'text' && e.bind?.key === 'scripture' && (
        <section className="prop-group">
          <h3>Reading emphasis</h3>
          <div className="prop-row">
            {(['alternate', 'none'] as Emphasis[]).map((m) => (
              <button
                key={m}
                type="button"
                className="prop-btn"
                onClick={() => {
                  const verses = parseVerses(e.paragraphs.map((p) => p.runs.map((r) => (r.sup ? `[${r.text}]` : r.text)).join('')).join(' '))
                  onChange({ ...e, paragraphs: scriptureParagraphs(verses, m) })
                }}
              >
                {m === 'alternate' ? 'Alternate bold verses' : 'All regular'}
              </button>
            ))}
          </div>
          <p className="prop-note">Double-click the text to bold or unbold individual verses.</p>
        </section>
      )}

      {e.type === 'text' && (
        <section className="prop-group">
          <h3>Text</h3>
          <div className="prop-row" data-format-bar>
            <select value={e.style.font} onChange={(ev) => style({ font: ev.target.value as TextStyle['font'] })} aria-label="Font">
              {FONTS.map((f) => (
                <option key={f} value={f}>
                  {FONT_LABEL[f]}
                </option>
              ))}
            </select>
            <Field label="Size" value={e.style.size} step={0.5} min={4} onChange={(size) => style({ size })} />
          </div>
          <div className="prop-row" data-format-bar>
            {(
              [
                ['bold', Bold],
                ['italic', Italic],
                ['underline', Underline],
              ] as const
            ).map(([k, Icon]) => (
              <button
                key={k}
                type="button"
                className="icon-btn"
                title={k[0].toUpperCase() + k.slice(1)}
                aria-label={k}
                onMouseDown={(ev) => {
                  // In the inline editor, format the selection; otherwise the whole box.
                  if (document.activeElement?.hasAttribute('data-inline-editor')) {
                    ev.preventDefault()
                    document.execCommand(k)
                  }
                }}
                onClick={() => !document.activeElement?.hasAttribute('data-inline-editor') && toggleRun(k)}
              >
                <Icon size={15} />
              </button>
            ))}
            <input type="color" value={e.style.color} onChange={(ev) => style({ color: ev.target.value })} aria-label="Text colour" />
            {(
              [
                ['left', AlignLeft],
                ['center', AlignCenter],
                ['right', AlignRight],
                ['justify', AlignJustify],
              ] as const
            ).map(([a, Icon]) => (
              <button key={a} type="button" className="icon-btn" aria-pressed={e.style.align === a} aria-label={'Align ' + a} onClick={() => style({ align: a as Align, ...{} })}>
                <Icon size={15} />
              </button>
            ))}
          </div>
          <div className="prop-grid">
            <Field label="Line spacing" value={e.style.lineHeight} step={0.05} min={0.5} onChange={(lineHeight) => style({ lineHeight })} />
            <Field label="Letter spacing" value={e.style.letterSpacing} step={0.1} onChange={(letterSpacing) => style({ letterSpacing })} />
            <Field label="Paragraph spacing" value={e.style.paraSpacing} step={1} min={0} onChange={(paraSpacing) => style({ paraSpacing })} />
            <Field label="Columns" value={e.style.columns} step={1} min={1} onChange={(columns) => style({ columns: Math.max(1, Math.round(columns)) })} />
            <Field label="Column gap" value={e.style.columnGap} step={2} min={0} onChange={(columnGap) => style({ columnGap })} />
            <Field label="Opacity %" value={(e.style.opacity ?? 1) * 100} step={5} min={0} onChange={(o) => style({ opacity: Math.min(1, Math.max(0, o / 100)) })} />
          </div>
          <label className="prop-field">
            <span>Fit</span>
            <select value={e.style.fit} onChange={(ev) => style({ fit: ev.target.value as Fit })}>
              <option value="manual">Manual</option>
              <option value="auto">Auto Fit (shrink to the minimum)</option>
              <option value="expand">Expand text box</option>
            </select>
          </label>
          {e.style.fit === 'auto' && <Field label="Minimum size" value={e.style.minSize} step={0.5} min={6} onChange={(minSize) => style({ minSize })} />}
          {e.base && (
            <button type="button" className="prop-btn" onClick={() => onChange({ ...e, style: e.base! })}>
              <RotateCcw size={13} aria-hidden="true" /> Reset Formatting
            </button>
          )}
        </section>
      )}

      {e.type === 'rules' && (
        <section className="prop-group">
          <h3>Writing lines</h3>
          <div className="prop-grid">
            <Field label="Spacing" value={e.spacing} step={1} min={8} onChange={(spacing) => onChange({ ...e, spacing })} />
            <Field label="Thickness" value={e.width} step={0.25} min={0.25} onChange={(width) => onChange({ ...e, width })} />
          </div>
        </section>
      )}
      {(e.type === 'line' || e.type === 'rect') && (
        <section className="prop-group">
          <h3>{e.type === 'line' ? 'Line' : 'Shape'}</h3>
          <div className="prop-row">
            {e.type === 'line' ? (
              <>
                <input type="color" value={e.stroke} onChange={(ev) => onChange({ ...e, stroke: ev.target.value })} aria-label="Line colour" />
                <Field label="Thickness" value={e.width} step={0.25} min={0.25} onChange={(width) => onChange({ ...e, width })} />
              </>
            ) : (
              <>
                <input type="color" value={e.fill === 'none' ? '#ffffff' : e.fill} onChange={(ev) => onChange({ ...e, fill: ev.target.value })} aria-label="Fill" />
                <Field label="Corner" value={e.radius ?? 0} step={1} min={0} onChange={(radius) => onChange({ ...e, radius })} />
              </>
            )}
          </div>
        </section>
      )}

      <section className="prop-group">
        <h3>Position</h3>
        <div className="prop-grid">
          <Field label="X" value={e.x} onChange={(x) => onChange({ ...e, x }, 'pos:' + e.id)} />
          <Field label="Y" value={e.y} onChange={(y) => onChange({ ...e, y }, 'pos:' + e.id)} />
          <Field label="Width" value={e.w} min={1} onChange={(w) => onChange({ ...e, w }, 'pos:' + e.id)} />
          <Field label="Height" value={e.h} min={0} onChange={(h) => onChange({ ...e, h }, 'pos:' + e.id)} />
        </div>
        <div className="prop-row">
          <button type="button" className="prop-btn" onClick={() => onLayer(1)}>
            Bring forward
          </button>
          <button type="button" className="prop-btn" onClick={() => onLayer(-1)}>
            Send backward
          </button>
        </div>
      </section>
    </div>
  )
}
