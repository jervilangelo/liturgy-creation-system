import { getStroke } from 'perfect-freehand'

export type Point = [number,number,number]
export type Tool = 'read'|'pen'|'highlight'|'underline'|'eraser'|'text'

export function outline(points:Point[],tool:Tool,thickness:number,stylus:boolean,done:boolean) {
  const size=tool==='highlight'?thickness*5:thickness
  const samples=tool==='underline'?[points[0],points[points.length-1]]:points
  const polygon=getStroke(samples,{
    size, thinning:tool==='pen'?.48:0, simulatePressure:!stylus,
    streamline:tool==='underline'?0:.36, smoothing:.55, last:done,
    start:{cap:true},end:{cap:true,taper:tool==='pen' && points.length>8?size:0},
  })
  if(!polygon.length)return ''
  const n=(v:number)=>Math.round(v*10)/10
  let path='M'+n(polygon[0][0])+' '+n(polygon[0][1])+' Q'
  for(let i=0;i<polygon.length;i++){
    const [x,y]=polygon[i], [a,b]=polygon[(i+1)%polygon.length]
    path+=n(x)+' '+n(y)+' '+n((x+a)/2)+' '+n((y+b)/2)+' '
  }
  return path+'Z'
}
