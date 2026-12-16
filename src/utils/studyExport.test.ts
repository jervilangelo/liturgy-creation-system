import { expect, it } from 'vitest'
import { quotationLimit } from './studyExport'
import { fingerprint } from './studyLayout'

const passage={canonical:'Romans 8:1',text:'example',verses:1,limited:false}
it('excludes incomplete passages, unknown ranges, half books and quotations at 25 percent',()=>{
  const notes='example '.repeat(4)
  expect(quotationLimit(passage,notes)).toBeUndefined()
  expect(quotationLimit(passage,'example '.repeat(3))).toBeTruthy()
  for(const change of [{limited:true},{verses:0},{verses:501},{canonical:'Jude 1',verses:13},
    {canonical:'Romans 1–Acts 2'},{canonical:'Romans 1, 3'},{canonical:'Unknown 1'}]){
    expect(quotationLimit({...passage,...change},notes)).toBeTruthy()
  }
  expect(quotationLimit({...passage,canonical:'1 John 1:3–5'},notes)).toBeUndefined()
})
it('detects changes to the passage even with unchanged length',()=>{
  expect(fingerprint('abc')).not.toBe(fingerprint('acb'))
})

