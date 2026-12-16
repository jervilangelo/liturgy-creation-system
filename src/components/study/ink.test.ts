import { expect, it } from 'vitest'
import { outline, type Point } from './ink'

it('produces closed paths for dots and pressure-sensitive pen strokes',()=>{
  const points:Point[]=[[0,0,.1],[10,20,.4],[30,30,.9]]
  for(const samples of [points.slice(0,1),points]){
    const path=outline(samples,'pen',4,true,true)
    expect(path).toMatch(/^M[\d. Q-]+Z$/)
    expect(path).not.toBe(outline(samples,'pen',4,false,true))
  }
  expect(outline(points,'underline',4,true,true)).toBe(outline([points[0],points[2]],'underline',4,true,true))
})

