import { describe, expect, it } from 'vitest'
import { placement, sniff } from './avatarImage'

describe('profile picture checks', () => {
  it('reads the real type from the bytes, not the name', () => {
    expect(sniff(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg')
    expect(sniff(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png')
    expect(sniff(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp')
    expect(sniff(new TextEncoder().encode('<svg xmlns='))).toBeNull()
    expect(sniff(new TextEncoder().encode('GIF89a......'))).toBeNull()
  })
})

describe('square crop', () => {
  it('fits the shorter side and centres a landscape picture', () => {
    const p = placement(1600, 900, 512, { zoom: 1, x: 0, y: 0 })
    expect(p.height).toBeCloseTo(512)
    expect(p.width).toBeCloseTo(910.2, 1)
    expect(p.left).toBeCloseTo(-199.1, 1)
    expect(p.top).toBeCloseTo(0)
  })
  it('never lets the picture leave a gap in the circle', () => {
    const p = placement(900, 1600, 512, { zoom: 1, x: 500, y: -2000 })
    expect(p.left).toBeCloseTo(0)
    expect(p.top + p.height).toBeCloseTo(512)
  })
  it('zooms around the centre', () => {
    const p = placement(1000, 1000, 512, { zoom: 2, x: 0, y: 0 })
    expect(p.width).toBe(1024)
    expect(p.left).toBe(-256)
  })
})
