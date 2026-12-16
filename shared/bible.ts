// Canonical order, chapters and verse counts (also used for quotation limits).
export const books: [string,number,number][] = [
  ['Genesis',50,1533],['Exodus',40,1213],['Leviticus',27,859],['Numbers',36,1288],['Deuteronomy',34,959],
  ['Joshua',24,658],['Judges',21,618],['Ruth',4,85],['1 Samuel',31,810],['2 Samuel',24,695],
  ['1 Kings',22,816],['2 Kings',25,719],['1 Chronicles',29,942],['2 Chronicles',36,822],['Ezra',10,280],
  ['Nehemiah',13,406],['Esther',10,167],['Job',42,1070],['Psalms',150,2461],['Proverbs',31,915],
  ['Ecclesiastes',12,222],['Song of Solomon',8,117],['Isaiah',66,1292],['Jeremiah',52,1364],['Lamentations',5,154],
  ['Ezekiel',48,1273],['Daniel',12,357],['Hosea',14,197],['Joel',3,73],['Amos',9,146],['Obadiah',1,21],
  ['Jonah',4,48],['Micah',7,105],['Nahum',3,47],['Habakkuk',3,56],['Zephaniah',3,53],['Haggai',2,38],
  ['Zechariah',14,211],['Malachi',4,55],['Matthew',28,1071],['Mark',16,678],['Luke',24,1151],['John',21,879],
  ['Acts',28,1007],['Romans',16,433],['1 Corinthians',16,437],['2 Corinthians',13,257],['Galatians',6,149],
  ['Ephesians',6,155],['Philippians',4,104],['Colossians',4,95],['1 Thessalonians',5,89],['2 Thessalonians',3,47],
  ['1 Timothy',6,113],['2 Timothy',4,83],['Titus',3,46],['Philemon',1,25],['Hebrews',13,303],['James',5,108],
  ['1 Peter',5,105],['2 Peter',3,61],['1 John',5,105],['2 John',1,13],['3 John',1,15],['Jude',1,25],['Revelation',22,404],
]

export function chapterOf(ref: string) {
  const text = ref.trim().replace(/^Psalm\b/i,'Psalms').replace(/^Song of Songs/i,'Song of Solomon')
  const index = books.findIndex(([name]) => text.toLowerCase() === name.toLowerCase() || text.toLowerCase().startsWith(name.toLowerCase() + ' '))
  if (index < 0) return null
  const [name, count, verses] = books[index]
  const chapter = count === 1 ? 1 : Number(/^\d+/.exec(text.slice(name.length).trim())?.[0])
  return chapter > 0 && chapter <= count ? { index, name, count, chapter, verses } : null
}

export function adjacent(ref: string, step: 1 | -1) {
  const c = chapterOf(ref)
  if (!c) return
  const chapter = c.chapter + step
  if (chapter >= 1 && chapter <= c.count) return c.name + ' ' + chapter
  const next = books[c.index + step]
  if (next) return next[0] + ' ' + (step === 1 ? 1 : next[1])
}

export const codes='GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'.split(' ')
const aliases:Record<string,string>={ps:'PSA',psalm:'PSA',jn:'JHN',mt:'MAT',mk:'MRK',lk:'LUK',jms:'JAS',phil:'PHP',philem:'PHM',songofsongs:'SNG',ex:'EXO',ezek:'EZK',is:'ISA'}
const compact=(s:string)=>s.toLowerCase().replace(/[.\s]/g,'')
export function matchesBook(index:number, query:string) {
  const q=compact(query)
  return compact(books[index][0]).startsWith(q)||codes[index].toLowerCase()===q||aliases[q]===codes[index]
}
export function expandReference(raw:string) {
  const value=raw.trim().replace(/[–—]/g,'-')
  const parts=/^([123]?\s*[a-zA-Z. ]+?)\s*(\d.*)$/.exec(value)
  if(!parts)return value
  const q=compact(parts[1])
  const matches=books.filter((_,i)=>matchesBook(i,q))
  const exact=books.find(([name],i)=>compact(name)===q||codes[i]===aliases[q]||codes[i]===q.toUpperCase())
  const book=exact??(matches.length===1?matches[0]:undefined)
  return book?book[0]+' '+parts[2]:value
}
