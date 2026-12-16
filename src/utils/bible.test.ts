import {it,expect} from 'vitest'
import {adjacent, books, chapterOf} from './bible'

it('navigates every chapter of all 66 books in both directions',()=>{
  expect(books).toHaveLength(66)
  const chapters=books.flatMap(([name,n])=>Array.from({length:n},(_,i)=>name+' '+(i+1)))
  expect(chapters.length).toBe(1189)
  chapters.forEach((ref,i)=>{
    expect(adjacent(ref,-1)).toBe(chapters[i-1])
    expect(adjacent(ref,1)).toBe(chapters[i+1])
  })
})
it('supports verse ranges, psalms, and numbered books',()=>{
  expect(adjacent('Psalm 130',1)).toBe('Psalms 131')
  expect(adjacent('1 John 5:1–3',1)).toBe('2 John 1')
  expect(chapterOf('Genesis 51')).toBeNull()
})
