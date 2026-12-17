import { memo } from 'react'
import { fitText, type Measure } from './layout'
import { ICONS, imageUrl, isIcon } from './assets'
import { CSS_FAMILY } from './fonts'
import { resolvePageRef } from './imposition'
import type { Element, Page } from './model'
import { FOLIO_BLUE } from './templates'

/** Folio position measured on the reference: centred, baseline 1156 pt from the top. */
export const FOLIO_BASELINE = 1156

function Draw({ e, measure, where }: { e: Element; measure: Measure; where: Map<string, number> }) {
  if (e.type === 'line') return <line x1={e.x} y1={e.y} x2={e.x + e.w} y2={e.y + e.h} stroke={e.stroke} strokeWidth={e.width} />
  if (e.type === 'rect')
    return <rect x={e.x} y={e.y} width={e.w} height={e.h} rx={e.radius} fill={e.fill} stroke={e.stroke} strokeWidth={e.strokeWidth} />
  if (e.type === 'rules') {
    const ys: number[] = []
    for (let y = e.y; y <= e.y + e.h + 0.01; y += e.spacing) ys.push(y)
    return (
      <g stroke={e.stroke} strokeWidth={e.width}>
        {ys.map((y) => (
          <line key={y} x1={e.x} y1={y} x2={e.x + e.w} y2={y} />
        ))}
      </g>
    )
  }
  if (e.type === 'image') {
    if (isIcon(e.src))
      return (
        <g transform={`translate(${e.x} ${e.y}) scale(${e.w / 24})`} fill="none" stroke="#000" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          {ICONS[e.src]?.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
      )
    return <image href={imageUrl(e.src)} x={e.x} y={e.y} width={e.w} height={e.h} opacity={e.opacity} preserveAspectRatio="xMidYMid meet" />
  }
  const t = resolvePageRef(e, where)
  const layout = fitText(t, measure)
  return (
    <g opacity={t.style.opacity}>
      {layout.lines.map((l, i) =>
        l.segments.map((s, k) => {
          const x = t.x + l.colX + s.x
          const y = t.y + l.y - (s.sup ? s.size * 0.62 : 0)
          return (
            <g key={i + ':' + k}>
              <text
                x={x}
                y={y}
                fontFamily={CSS_FAMILY[s.font]}
                fontWeight={s.bold ? 700 : 400}
                fontStyle={s.italic ? 'italic' : 'normal'}
                fontSize={s.size}
                fill={s.color}
                letterSpacing={t.style.letterSpacing || undefined}
                // Pin each word to its measured width: screen rounding never shifts line breaks or spaces.
                textLength={s.width > 0 ? s.width : undefined}
                lengthAdjust="spacing"
                textRendering="geometricPrecision"
                style={{ fontKerning: 'none' }}
              >
                {s.text}
              </text>
              {s.underline && <line x1={x} x2={x + s.width} y1={y + s.size * 0.12} y2={y + s.size * 0.12} stroke={s.color} strokeWidth={s.size * 0.05} />}
            </g>
          )
        }),
      )}
    </g>
  )
}

/** One bulletin page as vector SVG in points; the paper stays white in every app theme. */
export const PageSvg = memo(function PageSvg({
  page,
  size,
  number,
  measure,
  where,
  className,
}: {
  page: Page
  size: { w: number; h: number }
  number?: number
  measure: Measure
  where: Map<string, number>
  className?: string
}) {
  return (
    <svg viewBox={`0 0 ${size.w} ${size.h}`} className={'bulletin-paper ' + (className ?? '')} role="img" aria-label={page.name}>
      <rect width={size.w} height={size.h} fill="#ffffff" />
      {page.elements.map((e) => (
        <Draw key={e.id} e={e} measure={measure} where={where} />
      ))}
      {page.numbered && number !== undefined && (
        <text x={size.w / 2} y={FOLIO_BASELINE} textAnchor="middle" fontFamily={CSS_FAMILY.arimo} fontSize={18.99} fill={FOLIO_BLUE}>
          {number}
        </text>
      )}
    </svg>
  )
})
