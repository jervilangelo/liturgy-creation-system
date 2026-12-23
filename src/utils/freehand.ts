import { getStroke, type StrokeOptions } from 'perfect-freehand'

/**
 * Study Area annotation geometry. Freehand ink (pens, marker, highlighter, underline) is drawn by
 * perfect-freehand: getStroke() returns the outline polygon of a variable-width stroke, which is
 * filled as an SVG path (not stroked). Shapes (ellipse, rectangle, line, arrow) are plain SVG.
 * Coordinates are in the passage surface's own CSS pixels, so they don't depend on scrolling,
 * zoom or screen density.
 */
export type InkTool = 'fine' | 'pen' | 'marker' | 'highlight' | 'underline'
export type ShapeTool = 'ellipse' | 'rect' | 'line' | 'arrow'
export type Point = [x: number, y: number, pressure: number]

interface Base { id: string; color: string; dx: number; dy: number }
export type InkItem = Base & { kind: 'ink'; tool: InkTool; points: Point[]; size: number; opacity: number; pressure: boolean; smooth?: number }
export type ShapeItem = Base & { kind: ShapeTool; x1: number; y1: number; x2: number; y2: number; size: number; opacity: number }
export type TextItem = Base & { kind: 'text'; x: number; y: number; w: number; text: string; fontSize: number }
export type Item = InkItem | ShapeItem | TextItem

/**
 * Pen presets: each has its own feel instead of one configuration for every tool. Smoothing and
 * streamline follow the perfect-freehand demo's balance; `smooth` (the Smoothness slider) shifts both.
 */
export const DEFAULT_SMOOTH = 0.6
export const PRESETS: Record<InkTool, { size: number; thinning: number; smoothing: number; streamline: number; opacity: number; taper: boolean }> = {
  fine: { size: 2.6, thinning: 0.45, smoothing: 0.62, streamline: 0.6, opacity: 1, taper: true },
  pen: { size: 4.2, thinning: 0.5, smoothing: 0.65, streamline: 0.62, opacity: 1, taper: true },
  marker: { size: 8, thinning: 0.15, smoothing: 0.7, streamline: 0.68, opacity: 0.95, taper: false },
  highlight: { size: 18, thinning: 0, smoothing: 0.75, streamline: 0.72, opacity: 0.38, taper: false },
  underline: { size: 3.2, thinning: 0, smoothing: 0.5, streamline: 0, opacity: 1, taper: false },
}

export function strokeOptions(item: Pick<InkItem, 'tool' | 'size' | 'pressure' | 'smooth'>, last = true): StrokeOptions {
  const p = PRESETS[item.tool]
  const shift = ((item.smooth ?? DEFAULT_SMOOTH) - DEFAULT_SMOOTH) * 0.6
  const clamp = (n: number) => Math.min(0.95, Math.max(0, n))
  return {
    size: item.size,
    thinning: p.thinning,
    smoothing: clamp(p.smoothing + shift),
    streamline: p.streamline ? clamp(p.streamline + shift) : 0,
    // Real pressure only from styluses; mouse and touch get a natural simulated swell.
    simulatePressure: !item.pressure && p.thinning > 0,
    start: { cap: true, taper: 0 },
    end: { cap: true, taper: p.taper ? item.size * 1.5 : 0 },
    last,
  }
}

/** The library's recommended outline-to-path conversion (quadratic curves through midpoints). */
export function pathFromOutline(points: number[][]): string {
  const len = points.length
  if (len < 4) return ''
  const avg = (a: number, b: number) => (a + b) / 2
  const r = (n: number) => Math.round(n * 100) / 100
  let a = points[0]
  let b = points[1]
  const c = points[2]
  let d = `M${r(a[0])},${r(a[1])} Q${r(b[0])},${r(b[1])} ${r(avg(b[0], c[0]))},${r(avg(b[1], c[1]))} T`
  for (let i = 2; i < len - 1; i++) {
    a = points[i]
    b = points[i + 1]
    d += `${r(avg(a[0], b[0]))},${r(avg(a[1], b[1]))} `
  }
  return d + 'Z'
}

/** The filled outline of an ink item. An underline is drawn straight from its first to last point. */
export function inkPath(item: Pick<InkItem, 'tool' | 'points' | 'size' | 'pressure' | 'smooth'>, last = true): string {
  if (!item.points.length) return ''
  const pts = item.tool === 'underline' && item.points.length > 1 ? straighten(item.points) : item.points
  // A single tap still leaves a dot.
  const input = pts.length === 1 ? [pts[0], [pts[0][0] + 0.1, pts[0][1] + 0.1, pts[0][2]] as Point] : pts
  return pathFromOutline(getStroke(input, strokeOptions(item, last)))
}

/** An underline follows its own direction but lies flat when drawn nearly horizontal. */
function straighten(points: Point[]): Point[] {
  const a = points[0]
  const b = points[points.length - 1]
  const flat = Math.abs(b[1] - a[1]) < Math.max(6, Math.abs(b[0] - a[0]) * 0.12)
  const end: Point = [b[0], flat ? a[1] : b[1], b[2]]
  const steps = Math.max(2, Math.ceil(Math.hypot(end[0] - a[0], end[1] - a[1]) / 8))
  return Array.from({ length: steps + 1 }, (_, i) => [a[0] + ((end[0] - a[0]) * i) / steps, a[1] + ((end[1] - a[1]) * i) / steps, 0.5] as Point)
}

/** The arrowhead for an arrow shape (two short strokes at the end). */
export function arrowHead(x1: number, y1: number, x2: number, y2: number, size: number): string {
  const angle = Math.atan2(y2 - y1, x2 - x1)
  const len = Math.max(10, size * 4)
  const p = (d: number) => `${x2 - len * Math.cos(angle + d)},${y2 - len * Math.sin(angle + d)}`
  return `M${p(0.45)} L${x2},${y2} L${p(-0.45)}`
}

export interface Box { x: number; y: number; w: number; h: number }
export function bounds(item: Item): Box {
  if (item.kind === 'text') return { x: item.x + item.dx, y: item.y + item.dy, w: item.w, h: item.fontSize * 2.2 * Math.max(1, item.text.split('\n').length) }
  if (item.kind === 'ink') {
    const xs = item.points.map((p) => p[0])
    const ys = item.points.map((p) => p[1])
    const pad = item.size / 2
    return { x: Math.min(...xs) - pad + item.dx, y: Math.min(...ys) - pad + item.dy, w: Math.max(...xs) - Math.min(...xs) + pad * 2, h: Math.max(...ys) - Math.min(...ys) + pad * 2 }
  }
  const pad = item.size / 2
  return { x: Math.min(item.x1, item.x2) - pad + item.dx, y: Math.min(item.y1, item.y2) - pad + item.dy, w: Math.abs(item.x2 - item.x1) + pad * 2, h: Math.abs(item.y2 - item.y1) + pad * 2 }
}

const distToSegment = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
  const l = (bx - ax) ** 2 + (by - ay) ** 2
  const t = l ? Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / l)) : 0
  return Math.hypot(px - (ax + t * (bx - ax)), py - (ay + t * (by - ay)))
}

/** Whether a point (surface coordinates) touches an item, within `radius`. Uses the original geometry. */
export function hits(item: Item, x: number, y: number, radius: number): boolean {
  const px = x - item.dx
  const py = y - item.dy
  if (item.kind === 'text') {
    const b = bounds(item)
    return x >= b.x - radius && x <= b.x + b.w + radius && y >= b.y - radius && y <= b.y + b.h + radius
  }
  const reach = radius + item.size / 2
  if (item.kind === 'ink') {
    const pts = item.points
    if (pts.length === 1) return Math.hypot(px - pts[0][0], py - pts[0][1]) <= reach
    for (let i = 1; i < pts.length; i++) if (distToSegment(px, py, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) <= reach) return true
    return false
  }
  const { x1, y1, x2, y2 } = item
  if (item.kind === 'line' || item.kind === 'arrow') return distToSegment(px, py, x1, y1, x2, y2) <= reach
  if (item.kind === 'rect') {
    const [l, r, t, b] = [Math.min(x1, x2), Math.max(x1, x2), Math.min(y1, y2), Math.max(y1, y2)]
    return distToSegment(px, py, l, t, r, t) <= reach || distToSegment(px, py, r, t, r, b) <= reach || distToSegment(px, py, r, b, l, b) <= reach || distToSegment(px, py, l, b, l, t) <= reach
  }
  // Ellipse outline: normalised radial distance near 1.
  const cx = (x1 + x2) / 2
  const cy = (y1 + y2) / 2
  const rx = Math.max(1, Math.abs(x2 - x1) / 2)
  const ry = Math.max(1, Math.abs(y2 - y1) / 2)
  const k = Math.hypot((px - cx) / rx, (py - cy) / ry)
  return Math.abs(k - 1) * Math.min(rx, ry) <= reach
}

/** Adds pointer samples to a stroke, skipping near-duplicates so fast strokes stay continuous but light. */
export function addSample(points: Point[], x: number, y: number, pressure: number): void {
  const last = points[points.length - 1]
  if (last && Math.hypot(last[0] - x, last[1] - y) < 0.4) return
  points.push([Math.round(x * 100) / 100, Math.round(y * 100) / 100, pressure])
}
