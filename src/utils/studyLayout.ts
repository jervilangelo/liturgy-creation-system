// Persist only line offsets and geometry, never a copy of the passage.
export interface Row { start:number; end:number; y:number; heading:boolean; length:number }
export interface Page { height:number; rows:Row[] }
export interface Layout { width:number; size:number; signature:string; pages:Page[] }
export type Mark = {
  id:string; page:number; color:string; thickness:number
} & ({ tool:'pen'|'highlight'|'underline'; path:string } | { tool:'text'; text:string; x:number; y:number; size:number })

export function fingerprint(text:string) {
  let hash = 2166136261
  for(let i=0;i<text.length;i++) hash = Math.imul(hash ^ text.charCodeAt(i),16777619)
  return text.length + ':' + hash
}

export async function makeLayout(text:string, width:number, size:number):Promise<Layout> {
  await document.fonts.load(size+'px Lora')
  const ctx=document.createElement('canvas').getContext('2d')!
  const pages:Page[]=[]
  const step = Math.ceil(size*1.75)
  const pad = 14
  const max = width - 2*pad
  const height = Math.floor(width*1.32)
  let page:Page = {height,rows:[]}
  let y = pad+size
  let start = 0
  for (const line of text.split('\n')) {
    const heading = /^\S/.test(line) && !/\[\d+\]|\(ESV\)/.test(line)
    ctx.font = heading ? '600 '+(size*.86)+'px system-ui' : size+'px Lora'
    const measure = (v:string) => ctx.measureText(v.replace(/\[(\d+)\]/g,'$1 ')).width
    const write = (chunk:string) => {
      if (y + size*.5 + (heading ? step : 0) > height-pad && page.rows.length) {
        pages.push(page)
        page = {height,rows:[]}
        y = pad+size
      }
      page.rows.push({start,end:start+chunk.length,y,heading,length:Math.min(max,measure(chunk))})
      start+=chunk.length
      y+=step
    }
    let row = ''
    if (!line.trim()) y+=step*.5
    for(const word of line.match(/\s+|\S+\s*/g) ?? []) {
      if (row && measure(row+word)>max) { write(row);row='' }
      if (measure(word)>max) {
        for (const ch of word) {
          if (row && measure(row+ch)>max) {write(row);row=''}
          row+=ch
        }
      } else row+=word
    }
    if(row) write(row)
    start++
  }
  page.height=Math.min(height,Math.max(y+pad,step*4))
  pages.push(page)
  return {width,size,signature:fingerprint(text),pages}
}
