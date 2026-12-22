import { useEffect, useState } from 'react'
import type { Edition } from '../../../shared/editions'
import { ESV_COPYRIGHT, type Passage } from '../../../shared/scripture'
import { markExported, type Study } from '../../services/studies'
import { commentary, sources, type Commentary, type Selection } from '../../services/commentary'
import { exportLimit } from '../../utils/studyExport'
import { makeLayout, fingerprint, type Layout } from '../../utils/studyLayout'
import { primaryButton } from '../ActionButtons'
import { StudySheet } from './StudySheet'

interface Props {
  study: Study
  passage?: Passage
  edition: Edition
  selection: Selection
  close: () => void
}

export default function StudyExport({ study, passage, edition, selection, close }: Props) {
  const reason = exportLimit(edition, passage)
  const existing = passage && study.layout?.signature === fingerprint(passage.text) ? study.layout : undefined
  const mismatch = !!study.marks.length && !existing
  const [scripture, setScripture] = useState(!reason)
  const [marks, setMarks] = useState(!mismatch && !reason)
  const [notes, setNotes] = useState(true)
  const [reference, setReference] = useState(true)
  const [include, setInclude] = useState(false)
  const [extra, setExtra] = useState<Commentary | null>()
  const [layout, setLayout] = useState<Layout | undefined>(existing)
  const [failed, setFailed] = useState(false)
  const [paper, setPaper] = useState('A4')
  const [orientation, setOrientation] = useState('portrait')
  const { source, ref } = selection
  useEffect(() => {
    if (!include) return
    let live = true
    commentary({ source, ref }).then(
      (c) => {
        if (live) setExtra(c.sections.length ? c : null)
      },
      () => {
        if (live) setExtra(null)
      },
    )
    return () => {
      live = false
    }
  }, [include, source, ref])
  useEffect(() => {
    if (!scripture || !passage || layout) return
    let live = true
    makeLayout(passage.text, 640, 19)
      .then((result) => {
        if (live) setLayout(result)
      })
      .catch(() => {
        if (live) setFailed(true)
      })
    return () => {
      live = false
    }
  }, [scripture, passage, layout])
  useEffect(() => {
    const title = document.title
    const date = new Date(study.updated).toLocaleDateString('sv-SE', { timeZone: 'Asia/Manila' })
    document.title = 'ECCM-Study-' + study.reference.replace(/[^a-z0-9]+/gi, '-') + '-' + edition + '-' + date
    window.scrollTo(0, 0)
    return () => {
      document.title = title
    }
  }, [study.updated, study.reference, edition])
  const ready =
    (!scripture || (!reason && layout && !failed)) &&
    (!include || extra) &&
    (scripture || reference || include || (notes && study.notes.trim()))
  const width = orientation === 'landscape' ? 115 : paper === 'A4' ? 165 : 158
  return (
    <main className="study-export mx-auto p-3 sm:p-6 print:max-w-none print:p-0">
      <style>
        {'@page {size: ' +
          paper +
          ' ' +
          orientation +
          ';margin:18mm 16mm;@bottom-center{content:counter(page);font-size:9pt}}'}
      </style>
      <section aria-label="Export configuration" className="mb-5 space-y-3 text-sm print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button className="study-btn" onClick={close}>
            Back to study
          </button>
          <button className={primaryButton + ' study-primary'} disabled={!ready} onClick={() => { window.print(); markExported() }}>
            Download PDF
          </button>
        </div>
        <h1 className="text-lg font-semibold">Export preview · {edition}</h1>
        <fieldset className="grid grid-cols-2 gap-3 accent-accent">
          <label>
            <input
              type="checkbox"
              disabled={!!reason}
              checked={scripture}
              onChange={(e) => setScripture(e.target.checked)}
            />{' '}
            Scripture
          </label>
          <label>
            <input
              type="checkbox"
              disabled={!scripture || mismatch}
              checked={scripture && marks}
              onChange={(e) => setMarks(e.target.checked)}
            />{' '}
            Annotations
          </label>
          <label>
            <input type="checkbox" checked={notes} onChange={(e) => setNotes(e.target.checked)} /> Personal notes
          </label>
          <label>
            <input
              type="checkbox"
              checked={scripture || reference}
              disabled={scripture}
              onChange={(e) => setReference(e.target.checked)}
            />{' '}
            Reference
          </label>
          <label className="col-span-2">
            <input
              type="checkbox"
              checked={include}
              onChange={(e) => {
                setExtra(undefined)
                setInclude(e.target.checked)
              }}
            />{' '}
            Include commentary · {sources[source].author} · {ref}
          </label>
        </fieldset>
        <div className="paper-settings">
          <label>
            Paper size
            <select
              aria-label="Paper size"
              className="study-input"
              value={paper}
              onChange={(e) => setPaper(e.target.value)}
            >
              <option>A4</option>
              <option>Letter</option>
            </select>
          </label>
          <label>
            Orientation
            <select
              aria-label="Orientation"
              className="study-input"
              value={orientation}
              onChange={(e) => setOrientation(e.target.value)}
            >
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
          </label>
        </div>
        <p className="text-muted">
          {reason || 'For noncommercial ministry use.'} Choose Save as PDF in the print dialog and disable browser
          headers and footers.
        </p>
        {mismatch && <p role="alert">The passage changed. Artwork cannot be aligned and is excluded.</p>}
        {!ready && (
          <p role="status">
            {include && !extra
              ? extra === null
                ? 'Commentary unavailable. Uncheck it to continue.'
                : 'Loading commentary…'
              : scripture
                ? failed
                  ? 'Page layout failed. Reopen the preview to retry.'
                  : 'Preparing pages…'
                : 'Select content to export.'}
          </p>
        )}
      </section>
      {ready && (
        <article className="study-paper mx-auto max-w-[178mm] bg-white p-4 text-black wrap-anywhere sm:p-8 print:p-0">
          <h1 className="text-xl font-semibold">{study.title || 'Personal study'}</h1>
          {(scripture || reference) && (
            <p className="mt-1 text-sm">
              {study.reference} ({edition})
            </p>
          )}
          {scripture && layout && passage && (
            <>
              {layout.pages.map((_, index) => (
                <div key={index} className="mx-auto my-3 break-inside-avoid" style={{ maxWidth: width + 'mm' }}>
                  <StudySheet layout={layout} index={index} text={passage.text} marks={marks ? study.marks : []} />
                </div>
              ))}
              <p className="text-xs">
                {ESV_COPYRIGHT.replace('Publishers.', 'Publishers. ESV Text Edition: 2025.').replace(
                  'translated into',
                  'translated in whole or in part into',
                )}{' '}
                <a href="https://www.esv.org/">www.esv.org</a>
              </p>
            </>
          )}
          {notes && study.notes && (
            <section className="mt-5">
              <h2 className="break-after-avoid font-semibold">Personal notes</h2>
              <div className="whitespace-pre-wrap leading-relaxed">{study.notes}</div>
            </section>
          )}
          {include && extra && (
            <section className="mt-6 break-before-page">
              <h2 className="text-lg font-semibold">Commentary</h2>
              <p className="text-sm">{extra.citation}</p>
              {extra.sections.map((s) => (
                <div key={s.title}>
                  <h3 className="mt-4 break-after-avoid font-semibold">{s.title}</h3>
                  <div className="whitespace-pre-wrap leading-relaxed">{s.text}</div>
                </div>
              ))}
            </section>
          )}
        </article>
      )}
    </main>
  )
}
