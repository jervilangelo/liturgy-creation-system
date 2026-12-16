import { expect, it } from 'vitest'
import { modeFrom, resolveMode } from './appearance'

it('uses the OS for first visits and unrecognized preferences',()=>{
  for(const raw of [null,'','auto','system']) {
    expect(resolveMode(modeFrom(raw),true)).toBe('dark')
    expect(resolveMode(modeFrom(raw),false)).toBe('light')
  }
})
it('keeps explicit choices when the OS changes',()=>{
  for(const dark of [true,false]){
    for(const mode of ['light','dark'])expect(resolveMode(modeFrom(mode),dark)).toBe(mode)
  }
})
