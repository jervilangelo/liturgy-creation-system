import { useDarkReading } from '../../services/appearance'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Eraser, Highlighter, MousePointer2, Pen, Redo2, Trash2, Type, Underline, Undo2 } from 'lucide-react'
import type { Edition } from '../../../shared/editions'
import { saveLayer } from '../../services/studies'
import { fingerprint, makeLayout, type Layout, type Mark } from '../../utils/studyLayout'
import { ConfirmDialog } from '../ConfirmDialog'
import { StudySheet } from './StudySheet'
import { outline, type Point, type Tool } from './ink'

const tools = [
  ['read','Read',MousePointer2,'R'], ['pen','Pen',Pen,'P'], ['highlight','Highlighter',Highlighter,'H'],
  ['underline','Underline',Underline,'U'], ['text','Text',Type,'T'], ['eraser','Eraser',Eraser,'E'],
] as const
const ink = { Black:'#181818', Red:'#b42318', Blue:'#154eb3', Green:'#137448', Purple:'#693aa6', Teal:'#249e89' }
const light = { Yellow:'#ffd000', Pink:'#fb679a', Green:'#44d981', Blue:'#48baff' }

interface Props {
  edition:Edition
  id:string
  width:number
  size:number
  text:string
  layout?:Layout
  marks:Mark[]
  exit:()=>void
}

export default function Annotations({edition,id,width,size,text,layout,marks,exit}:Props) {
  const container=useRef<HTMLDivElement>(null)
  const [sheet,setSheet]=useState(layout)
  const [failed,setFailed]=useState(false)
  const [tool,setTool]=useState<Tool>('read')
  const [pen,setPen]=useState<string>()
  const darkReading=useDarkReading()
  const [highlight,setHighlight]=useState(light.Yellow)
  const [thickness,setThickness]=useState(3)
  const [clear,setClear]=useState(false)
  const [past,setPast]=useState<Mark[][]>([])
  const [future,setFuture]=useState<Mark[][]>([])
  const active=useRef<{pointer:number;color:string;points:Point[];frame:number;preview:SVGPathElement;stylus:boolean}|null>(null)
  const color=tool==='highlight'?highlight:pen??(darkReading?ink.Teal:ink.Black)

  useEffect(()=>{
    if(layout) return
    let live=true
    const w=Math.max(320,Math.min(width,container.current!.clientWidth))
    makeLayout(text,w,size).then(l=>{if(live)setSheet(l)}).catch(()=>{if(live)setFailed(true)})
    return ()=>{live=false}
  },[layout,size,width,text])
  useEffect(()=>()=>{if(active.current)cancelAnimationFrame(active.current.frame)},[])

  const save=(next:Mark[])=>saveLayer(id,edition,{marks:next,layout:sheet})
  const commit=(next:Mark[])=>{
    setPast([...past.slice(-49),marks])
    setFuture([])
    save(next)
  }
  const undo=()=>{
    if(!past.length)return
    setPast(past.slice(0,-1));setFuture([...future,marks]);save(past[past.length-1])
  }
  const redo=()=>{
    if(!future.length)return
    setFuture(future.slice(0,-1));setPast([...past,marks]);save(future[future.length-1])
  }
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(!container.current?.getClientRects().length || active.current || document.querySelector('dialog[open]') || (e.target as HTMLElement).closest('input,textarea,select,[contenteditable]'))return
      if(e.altKey)return
      if(e.ctrlKey||e.metaKey){
        if(e.key.toLowerCase()==='z'){e.preventDefault();if(e.shiftKey)redo();else undo()}
        else if(e.key.toLowerCase()==='y'){e.preventDefault();redo()}
        return
      }
      const target=tools.find(t=>t[3]===e.key.toUpperCase())
      if(target)setTool(target[0])
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  })

  if(failed || (sheet && sheet.signature!==fingerprint(text))) return <div role="alert">
    The passage layout could not be restored safely. The original annotations are preserved.
    <button className="study-btn" onClick={exit}>Read without annotations</button>
  </div>

  function sample(e:PointerEvent<HTMLDivElement>) {
    const stroke=active.current
    if(!stroke || stroke.pointer!==e.pointerId)return
    const inv=stroke.preview.ownerSVGElement!.getScreenCTM()!.inverse()
    const events=e.nativeEvent.getCoalescedEvents?.()
    for(const point of events?.length?events:[e.nativeEvent]){
      const {x,y}=new DOMPoint(point.clientX,point.clientY).matrixTransform(inv)
      const last=stroke.points.at(-1)
      if(last && Math.hypot(last[0]-x,last[1]-y)<.3)continue
      stroke.points.push([x,y,stroke.stylus?point.pressure||last?.[2]||.5:.5])
    }
  }

  function down(e:PointerEvent<HTMLDivElement>,page:number) {
    if(!sheet || tool==='read' || !e.isPrimary || e.button!==0 || active.current)return
    const svg=e.currentTarget.querySelector('svg')!
    const pos=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM()!.inverse())
    const base={page,id:crypto.randomUUID(),thickness,color}
    if(tool==='eraser'){
      const hit=(e.target as SVGElement).closest('[data-mark]')?.getAttribute('data-mark')
      if(hit)commit(marks.filter(m=>m.id!==hit))
      return
    }
    if(tool==='text'){
      const note=window.prompt('Text annotation')
      if(!note?.trim())return
      const font=12+thickness
      const ctx=document.createElement('canvas').getContext('2d')!
      ctx.font=font+'px system-ui'
      const length=ctx.measureText(note).width+6
      if(length>sheet.width){window.alert('Use a shorter annotation or add this to Personal Notes.');return}
      commit([...marks,{...base,tool,text:note,size:font,x:Math.max(2,Math.min(pos.x,sheet.width-length)),
        y:Math.max(font,Math.min(pos.y,sheet.pages[page].height-6))}])
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    const preview=svg.querySelector<SVGPathElement>('[data-live]')!
    active.current={pointer:e.pointerId,color,points:[],preview,stylus:e.pointerType==='pen',frame:0}
    move(e)
  }

  function move(e:PointerEvent<HTMLDivElement>) {
    const stroke=active.current
    if(!stroke || stroke.pointer!==e.pointerId)return
    sample(e)
    if(!stroke.frame)stroke.frame=requestAnimationFrame(()=>{
      stroke.frame=0
      stroke.preview.setAttribute('d',outline(stroke.points,tool,thickness,stroke.stylus,false))
    })
  }

  function end(e:PointerEvent<HTMLDivElement>,page:number,cancel=false) {
    const stroke=active.current
    if(!stroke || stroke.pointer!==e.pointerId)return
    if(!cancel)sample(e)
    active.current=null
    cancelAnimationFrame(stroke.frame)
    stroke.preview.removeAttribute('d')
    if(!cancel && (tool==='pen'||tool==='highlight'||tool==='underline')){
      const path=outline(stroke.points,tool,thickness,stroke.stylus,true)
      if(path)commit([...marks,{id:crypto.randomUUID(),page,color:stroke.color,thickness,tool,path}])
    }
  }

  return <div ref={container}>
    <div className="ink-bar">
      <div className="ink-tools">
        {tools.map(([name,label,Icon,k])=><button type="button" key={name} title={label+' ('+k+')'} aria-label={label}
          className="study-btn" aria-pressed={tool===name} onClick={()=>setTool(name)}><Icon size={17}/></button>)}
        <button className="study-btn" aria-label="Undo" title="Undo" disabled={!past.length} onClick={undo}><Undo2 size={16}/></button>
        <button className="study-btn" aria-label="Redo" title="Redo" disabled={!future.length} onClick={redo}><Redo2 size={16}/></button>
        <button className="study-btn" aria-label="Clear annotations" title="Clear annotations" disabled={!marks.length} onClick={()=>setClear(true)}><Trash2 size={16}/></button>
        <button className="study-btn" aria-label="Return to Reader" onClick={exit}>Reader</button>
      </div>
      {tool!=='read' && tool!=='eraser' && <div className="ink-colors">
        {Object.entries(tool==='highlight'?light:ink).map(([label,c])=>
          <button key={c} className="study-btn" aria-pressed={color===c} title={label} aria-label={label}
            onClick={()=>tool==='highlight'?setHighlight(c):setPen(c)}>
            <span className="size-4 rounded-full" style={{backgroundColor:c}}/>
          </button>)}
        <input className="h-10 w-24 accent-accent" aria-label="Thickness" type="range" min="1" max="8" value={thickness} onChange={e=>setThickness(+e.target.value)}/>
      </div>}
    </div>
    {!sheet && <p role="status">Preparing pages…</p>}
    {sheet?.pages.map((_,i)=><div key={i} style={{maxWidth:sheet.width,touchAction:tool==='read'?'auto':'none'}}
      className={'mx-auto mb-3 outline-1 outline-rule '+(tool==='read'?'select-text':'cursor-crosshair select-none')}
      onPointerDown={e=>down(e,i)} onPointerMove={move} onPointerUp={e=>end(e,i)}
      onLostPointerCapture={e=>end(e,i,true)} onPointerCancel={e=>end(e,i,true)}>
      <StudySheet text={text} layout={sheet} index={i} marks={marks}>
        <path data-live="" pointerEvents="none" fill={color} opacity={tool==='highlight'?.36:1}/>
      </StudySheet>
    </div>)}
    <ConfirmDialog open={clear} title="Clear annotations?" message="Remove all marks from this study? Your notes will stay."
      confirmLabel="Clear marks" onCancel={()=>setClear(false)} onConfirm={()=>{commit([]);setClear(false)}}/>
  </div>
}
