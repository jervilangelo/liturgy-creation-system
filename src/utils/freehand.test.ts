import { describe, expect, it } from 'vitest'
import { getStroke } from 'perfect-freehand'
import { addSample, arrowHead, bounds, hits, inkPath, pathFromOutline, PRESETS, strokeOptions, type InkItem, type Point, type ShapeItem } from './freehand'

const ink = (tool: InkItem['tool'], points: Point[], pressure = false): InkItem => ({ id: 'a', kind: 'ink', tool, points, size: PRESETS[tool].size, opacity: PRESETS[tool].opacity, pressure, color: '#f00', dx: 0, dy: 0 })
const circle = (cx: number, cy: number, r: number): Point[] => Array.from({ length: 40 }, (_, i) => [cx + r * Math.cos((i / 39) * Math.PI * 2), cy + r * Math.sin((i / 39) * Math.PI * 2), 0.5])

describe('perfect-freehand strokes', () => {
  it('turns a freehand circle into one closed, filled outline path', () => {
    const d = inkPath(ink('pen', circle(100, 50, 30)))
    expect(d).toMatch(/^M[\d.]+,[\d.]+ Q.+Z$/)
    expect(d.length).toBeGreaterThan(100)
  })
  it('uses real pressure from a stylus and simulates it for mouse and touch', () => {
    expect(strokeOptions({ tool: 'pen', size: 4, pressure: true }).simulatePressure).toBe(false)
    expect(strokeOptions({ tool: 'pen', size: 4, pressure: false }).simulatePressure).toBe(true)
    expect(strokeOptions({ tool: 'highlight', size: 18, pressure: false })).toMatchObject({ thinning: 0, simulatePressure: false })
  })
  it('gives each preset its own feel', () => {
    expect(PRESETS.fine.size).toBeLessThan(PRESETS.pen.size)
    expect(PRESETS.marker.size).toBeGreaterThan(PRESETS.pen.size)
    expect(PRESETS.highlight.opacity).toBeLessThan(0.5)
  })
  it('draws a dot for a tap and nothing for no points', () => {
    expect(inkPath(ink('pen', [[10, 10, 0.5]]))).not.toBe('')
    expect(inkPath(ink('pen', []))).toBe('')
    expect(pathFromOutline([[0, 0], [1, 1]])).toBe('')
  })
  it('keeps an underline flat when drawn nearly horizontal', () => {
    const d = inkPath(ink('underline', [[0, 100, 0.5], [40, 103, 0.5], [120, 104, 0.5]]))
    const ys = [...d.matchAll(/[\d.]+,([\d.]+)/g)].map((m) => Number(m[1]))
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(PRESETS.underline.size + 1)
  })
  it('skips near-duplicate samples during fast input', () => {
    const pts: Point[] = []
    addSample(pts, 0, 0, 0.5)
    addSample(pts, 0.1, 0.1, 0.5)
    addSample(pts, 5, 5, 0.5)
    expect(pts).toHaveLength(2)
  })
})

describe('selection and erasing', () => {
  it('hits a freehand stroke near its path but not far from it', () => {
    const item = ink('pen', circle(100, 50, 30))
    expect(hits(item, 130, 50, 3)).toBe(true)
    expect(hits(item, 100, 50, 3)).toBe(false)
  })
  it('hits shape outlines, honours moves, and reports bounds', () => {
    const ellipse: ShapeItem = { id: 'e', kind: 'ellipse', x1: 0, y1: 0, x2: 100, y2: 40, size: 3, opacity: 1, color: '#00f', dx: 10, dy: 0 }
    expect(hits(ellipse, 110, 20, 2)).toBe(true)
    expect(hits(ellipse, 60, 20, 2)).toBe(false)
    expect(bounds(ellipse)).toEqual({ x: 8.5, y: -1.5, w: 103, h: 43 })
    const rect: ShapeItem = { ...ellipse, kind: 'rect', dx: 0 }
    expect(hits(rect, 50, 0, 2)).toBe(true)
    expect(hits(rect, 50, 20, 2)).toBe(false)
  })
  it('draws an arrowhead at the end of an arrow', () => {
    expect(arrowHead(0, 0, 100, 0, 3)).toContain('L100,0')
  })
})

it('Smoothness changes how much the outline follows hand jitter', () => {
  const jitter: Point[] = Array.from({ length: 40 }, (_, i) => [i * 4, (i % 2 ? 3 : -3), 0.5] as Point)
  // A smoother outline wiggles less, so its perimeter is shorter.
  const perimeter = (smooth: number) => {
    const o = getStroke(jitter, strokeOptions({ tool: 'pen', size: 4, pressure: false, smooth }))
    return o.reduce((sum, p, i) => sum + Math.hypot(p[0] - o[(i + 1) % o.length][0], p[1] - o[(i + 1) % o.length][1]), 0)
  }
  expect(perimeter(1)).toBeLessThan(perimeter(0.6))
  expect(perimeter(0.6)).toBeLessThan(perimeter(0))
})
