import { Check, Monitor, Moon, Sun } from 'lucide-react'
import { useId, useRef } from 'react'
import { modes, type Mode } from '../utils/appearance'
import { setAppearance, useAppearance } from '../services/appearance'

const options = {
  light: {label:'Light Mode', icon:Sun},
  dark: {label:'Dark Mode', icon:Moon},
  system: {label:'System Default', icon:Monitor},
}

export function Appearance() {
  const mode=useAppearance()
  const id=useId()
  const trigger=useRef<HTMLButtonElement>(null)
  const popover=useRef<HTMLDivElement>(null)
  const Icon=options[mode].icon
  const close=()=>{
    popover.current?.hidePopover()
    trigger.current?.focus({preventScroll:true})
  }
  function choose(next:Mode){
    setAppearance(next)
    close()
  }
  return <div className="appearance">
    <button ref={trigger} type="button" className="appearance-trigger" aria-label="Appearance" aria-haspopup="menu"
      title={'Appearance · '+options[mode].label} popoverTarget={id}
      onKeyDown={e=>{
        if(e.key==='ArrowDown'||e.key==='ArrowUp'){
          e.preventDefault()
          popover.current?.showPopover()
        }
      }}>
      <Icon size={18} strokeWidth={1.75} aria-hidden/>
    </button>
    <div ref={popover} id={id} popover="auto" role="menu" aria-label="Appearance" className="appearance-menu"
      onBeforeToggle={e=>{
        if(e.newState!=='open'||!trigger.current)return
        const bounds=trigger.current.getBoundingClientRect()
        e.currentTarget.style.top=bounds.bottom+6+'px'
        e.currentTarget.style.right=Math.max(12,innerWidth-bounds.right)+'px'
      }}
      onToggle={e=>{
        if(e.newState==='open')popover.current?.querySelector<HTMLElement>('[aria-checked=true]')?.focus({preventScroll:true})
      }}
      onBlur={e=>{if(e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))popover.current?.hidePopover()}}
      onKeyDown={e=>{
        if(e.key==='Escape'){e.preventDefault();close();return}
        const items=Array.from(e.currentTarget.querySelectorAll('button'))
        const index=items.indexOf(e.target as HTMLButtonElement)
        const dest:Record<string,number>={ArrowDown:(index+1)%3,ArrowUp:(index+2)%3,Home:0,End:2}
        if(Object.hasOwn(dest,e.key)){e.preventDefault();items[dest[e.key]].focus()}
      }}>
      {modes.map(value=>{
        const {icon:Glyph,label}=options[value]
        return <button type="button" key={value} role="menuitemradio" aria-checked={mode===value}
          tabIndex={mode===value?0:-1} onClick={()=>choose(value)}>
          <Glyph size={17} aria-hidden/>{label}{mode===value&&<Check size={16} aria-hidden/>}
        </button>
      })}
    </div>
  </div>
}
