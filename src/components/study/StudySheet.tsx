import { memo, type ReactNode } from 'react'
import type { Layout, Mark } from '../../utils/studyLayout'

interface Props {
  text:string
  layout:Layout
  index:number
  marks:Mark[]
  children?:ReactNode
}

const Words = memo(function Words({layout,text,index}:Pick<Props,'layout'|'text'|'index'>) {
  return <g className="scripture-words" fill="#1d1d1b" style={{whiteSpace:'pre'}}>
    {layout.pages[index].rows.map(({start,end,y,heading,length})=>
      <text key={start} x="14" y={y} fontSize={heading?layout.size*.86:layout.size}
        fontFamily={heading?'system-ui':'Lora,Georgia,serif'} fontWeight={heading?600:400}
        textLength={length || undefined} lengthAdjust="spacingAndGlyphs">
        {text.slice(start,end).split(/(\[\d+\])/).map((part,i)=> i%2
          ? <tspan key={i} fontSize="65%" baselineShift="super">{part.slice(1,-1)+' '}</tspan>
          : part)}
      </text>)}
  </g>
})

export function StudySheet({text,layout,index,marks,children}:Props) {
  const height=layout.pages[index].height
  return <svg className="block h-auto w-full" width={layout.width} height={height}
    viewBox={'0 0 '+layout.width+' '+height} xmlns="http://www.w3.org/2000/svg">
    <Words layout={layout} text={text} index={index}/>
    {marks.map(mark=>mark.page!==index?null:mark.tool==='text'
      ? <text key={mark.id} data-mark={mark.id} x={mark.x} y={mark.y} fontSize={mark.size} fill={mark.color}
          fontFamily="system-ui" pointerEvents="bounding-box">{mark.text}</text>
      : <path data-highlight={mark.tool==='highlight'||undefined} key={mark.id} data-mark={mark.id} d={mark.path} fill={mark.color} opacity={mark.tool==='highlight'?.36:1}
          style={{mixBlendMode:mark.tool==='highlight'?'multiply':'normal'}}/>)}
    {children}
  </svg>
}
