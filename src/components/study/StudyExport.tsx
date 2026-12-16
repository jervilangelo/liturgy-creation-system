import { useEffect, useState } from 'react'
import { ESV_COPYRIGHT, type Passage } from '../../../shared/scripture'
import type { Study } from '../../services/studies'
import { quotationLimit } from '../../utils/studyExport'
import { makeLayout, fingerprint, type Layout } from '../../utils/studyLayout'
import { primaryButton } from '../ActionButtons'
import { StudySheet } from './StudySheet'

export default function StudyExport({study,passage,close}:{study:Study;passage?:Passage;close:()=>void}) {
  const [mode,setMode]=useState('reference')
  const [confirmed,setConfirmed]=useState(false)
  const [layout,setLayout]=useState<Layout | undefined>(()=>passage && study.layout?.signature===fingerprint(passage.text)?study.layout:undefined)
  const [failed,setFailed]=useState(false)
  const reason=passage?.edition && passage.edition!=='ESV'?'Export permission unavailable for this edition.':!passage?'Scripture is unavailable.':study.marks.length && study.layout?.signature!==fingerprint(passage.text)
    ? 'The passage has changed. Marks cannot be safely aligned.' : quotationLimit(passage,study.notes)
  const combined=mode==='combined' && !reason && confirmed
  useEffect(()=>{
    if(!combined || !passage || layout)return
    let live=true
    makeLayout(passage.text,640,19).then(result=>{if(live)setLayout(result)}).catch(()=>{if(live)setFailed(true)})
    return ()=>{live=false}
  },[combined,passage,layout])
  useEffect(()=>{
    const title=document.title
    const date=new Date(study.updated).toLocaleDateString('sv-SE',{timeZone:'Asia/Manila'})
    document.title='ECCM-Study-'+study.reference.replace(/[^a-z0-9]+/gi,'-')+'-'+date
    window.scrollTo(0,0)
    return ()=>{document.title=title}
  },[study])
  const ready=mode!=='combined'||(combined && layout && !failed)
  return <main className="mx-auto max-w-3xl p-3 sm:p-6 print:p-0">
    <section className="mb-5 space-y-3 text-sm print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button className="study-btn" onClick={close}>Back to study</button>
        <button className={primaryButton} disabled={!ready} onClick={()=>window.print()}>Print / Save as PDF</button>
      </div>
      <h1 className="text-lg font-semibold">Export preview</h1>
      <select aria-label="Export contents" className="study-input w-full" value={mode} onChange={e=>setMode(e.target.value)}>
        <option value="notes" disabled={!study.notes.trim()}>Personal notes only</option>
        <option value="reference">Personal notes and reference</option>
        <option disabled>Scripture and marks alone (permission required)</option>
        <option value="combined" disabled={!!reason}>Notes, Scripture and annotations</option>
      </select>
      <p className="text-muted">Choose A4 and disable browser headers and footers. {reason} <a className="underline" href="https://www.crossway.org/permissions/" target="_blank" rel="noreferrer">ESV permissions</a></p>
      {mode==='combined' && <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I confirm this is a private, noncommercial reflection with original notes and no additional quotations, commentary or biblical reference material.</label>}
      {!ready && <p role="status">{failed?'Unable to prepare pages. Reopen the preview to try again.':confirmed?'Preparing pages…':'Confirm the quotation terms to preview this export.'}</p>}
    </section>
    {ready && <article className="study-paper mx-auto max-w-[178mm] bg-white p-4 text-black wrap-anywhere sm:p-8 print:p-0">
      <h1 className="text-xl font-semibold">{study.title}</h1>
      {mode!=='notes' && <p className="mt-1 text-sm">{study.reference}{combined?' (ESV)':''}</p>}
      {combined && layout && passage && <>
        {layout.pages.map((_,index)=><div key={index} className="study-sheet mx-auto my-4 max-w-[166mm] break-inside-avoid">
          <StudySheet layout={layout} index={index} text={passage.text} marks={study.marks}/>
        </div>)}
        <p className="text-xs">{ESV_COPYRIGHT.replace('Publishers.', 'Publishers. ESV Text Edition: 2025.').replace('translated into','translated in whole or in part into')} <a href="https://www.esv.org/">www.esv.org</a></p>
      </>}
      <div className="mt-5 whitespace-pre-wrap leading-relaxed">{study.notes}</div>
    </article>}
  </main>
}

