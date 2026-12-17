import { expect, it } from 'vitest'
import { modeFrom, resolveMode } from './appearance'

it('defaults to light for first visits and unrecognized preferences',()=>{
  for(const raw of [null,'','auto']) {
    expect(modeFrom(raw)).toBe('light')
  }
})
it('follows the OS when System Default is selected',()=>{
  expect(resolveMode(modeFrom('system'),true)).toBe('dark')
  expect(resolveMode(modeFrom('system'),false)).toBe('light')
})
it('keeps explicit choices when the OS changes',()=>{
  for(const dark of [true,false]){
    for(const mode of ['light','dark'])expect(resolveMode(modeFrom(mode),dark)).toBe(mode)
  }
})
