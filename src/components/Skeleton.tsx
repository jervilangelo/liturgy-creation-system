import type { CSSProperties, ReactNode } from 'react'

/** A placeholder in the shape of the content being retrieved. Screen readers hear `label`. */
export function Skeleton({ label, className = '', style, children }: { label: string; className?: string; style?: CSSProperties; children: ReactNode }) {
  return (
    <div role="status" className={'skeleton ' + className} style={style}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  )
}

/** One placeholder line or block. */
export function Bar({ w = '100%', h, kind }: { w?: string | number; h?: string | number; kind?: 'title' | 'block' }) {
  return <span aria-hidden="true" className={'skeleton-bar' + (kind ? ' ' + kind : '')} style={{ width: w, height: h }} />
}

/** Lines of running text, the last one shorter, as a paragraph would end. */
export function TextLines({ count = 4, last = '62%' }: { count?: number; last?: string }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <Bar key={i} w={i === count - 1 ? last : i % 3 === 1 ? '94%' : '100%'} />
      ))}
    </>
  )
}

/** The macOS spoked activity indicator, sized by the font size and coloured by the text. */
export function Activity({ className = '' }: { className?: string }) {
  return (
    <span aria-hidden="true" className={'activity ' + className}>
      {Array.from({ length: 8 }, (_, i) => (
        <i key={i} style={{ transform: `rotate(${i * 45}deg)`, animationDelay: `${(i - 8) * 0.1}s` }} />
      ))}
    </span>
  )
}
