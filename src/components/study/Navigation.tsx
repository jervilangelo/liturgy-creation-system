import { ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { adjacent, books, chapterOf } from '../../utils/bible'
import { useState } from 'react'

export function Navigation({ reference, go }: { reference:string; go:(ref:string)=>void }) {
  const current = chapterOf(reference)
  const [book,setBook] = useState(current?.name ?? '')
  const match = books.find(([name])=>name.toLowerCase()===book.toLowerCase())
  const prev = adjacent(reference,-1)
  const next = adjacent(reference,1)
  return <div className="flex flex-wrap items-center gap-2">
    <div className="flex min-w-0 flex-[1_1_19rem] gap-1">
      <button aria-label="Previous chapter" disabled={!prev} className="study-btn" onClick={()=>prev && go(prev)}><ChevronLeft size={17}/></button>
      <input aria-label="Bible book" list="bible-books" value={book} placeholder="Book" className="study-input min-w-0 flex-1"
        onFocus={e=>e.target.select()} onChange={e=>setBook(e.target.value)}
        onKeyDown={e=>{if(e.key==='Enter' && match) go(match[0]+' 1')}}/>
      <datalist id="bible-books">{books.map(([name])=><option key={name} value={name}/>)}</datalist>
      <select className="study-input w-20" aria-label="Chapter" disabled={!match}
        value={current?.name===match?.[0] ? current?.chapter ?? '' : ''} onChange={e=>go(book+' '+e.target.value)}>
        <option value="" disabled>Ch.</option>
        {Array.from({length: match?.[1] ?? 0},(_,i)=><option key={i} value={i+1}>{i+1}</option>)}
      </select>
      <button aria-label="Next chapter" disabled={!next} className="study-btn" onClick={()=>next && go(next)}><ChevronRight size={17}/></button>
    </div>
    <form className="flex min-w-0 flex-[1_1_13rem] gap-1" onSubmit={e=>{
      e.preventDefault()
      go(String(new FormData(e.currentTarget).get('reference')))
    }}>
      <input className="study-input min-w-0 flex-1" name="reference" defaultValue={reference} aria-label="Scripture reference" placeholder="Romans 8:1–4" required maxLength={120}/>
      <button className="study-btn" aria-label="Look up reference"><Search size={17}/></button>
    </form>
  </div>
}
