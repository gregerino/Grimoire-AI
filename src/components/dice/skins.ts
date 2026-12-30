// The look of the dice in each game, painted here. No pictures are loaded.
import { CanvasTexture, Color, MeshStandardMaterial, SRGBColorSpace, type Texture } from 'three'

import { label, shapeOf } from './shapes'

export interface Skin {
  font: string
  digits: string
  /** Paints stone or worn plastic over the whole sheet. */
  ground: (g: CanvasRenderingContext2D, size: number, random: () => number) => void
  side: { roughness: number; metalness: number; envMapIntensity: number }
  edge: { color: string; roughness: number; metalness: number; envMapIntensity: number }
  light: { key: string; fill: string; rim: string }
}

/** The same numbers every time, so a die looks the same after a reload. */
export function seeded(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const emerald: Skin = {
  font: '600 {size}px "EB Garamond", Georgia, serif',
  digits: '#F8EFD9',
  ground(g, size, random) {
    g.fillStyle = '#0A4A37'
    g.fillRect(0, 0, size, size)
    for (let i = 0; i < 90; i++) {
      const [x, y, r] = [random() * size, random() * size, size * (0.05 + random() * 0.14)]
      const cloud = g.createRadialGradient(x, y, 0, x, y, r)
      cloud.addColorStop(0, i % 3 ? 'rgba(4,38,29,.42)' : 'rgba(32,116,86,.34)')
      cloud.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = cloud
      g.fillRect(x - r, y - r, r * 2, r * 2)
    }
    // Veins that wander over the sheet.
    for (let i = 0; i < 46; i++) {
      let [x, y, way] = [random() * size, random() * size, random() * Math.PI * 2]
      g.beginPath()
      g.moveTo(x, y)
      for (let k = 0; k < 26; k++) { way += (random() - 0.5) * 0.9; x += Math.cos(way) * size * 0.012; y += Math.sin(way) * size * 0.012; g.lineTo(x, y) }
      g.lineWidth = size * (0.0006 + random() * 0.0016)
      g.strokeStyle = i % 6 === 0 ? 'rgba(204,178,118,.3)' : 'rgba(126,190,160,.2)'
      g.stroke()
    }
  },
  side: { roughness: 0.46, metalness: 0, envMapIntensity: 0.32 },
  edge: { color: '#B08B4F', roughness: 0.36, metalness: 0.85, envMapIntensity: 1.5 },
  light: { key: '#FFF1D6', fill: '#8FB5A8', rim: '#FFC979' },
}

const field: Skin = {
  font: '700 {size}px LSBarlow, Impact, sans-serif',
  digits: '#EFEBDD',
  ground(g, size, random) {
    g.fillStyle = '#3B4236'
    g.fillRect(0, 0, size, size)
    for (let i = 0; i < 70; i++) {
      const [x, y, r] = [random() * size, random() * size, size * (0.05 + random() * 0.13)]
      const patch = g.createRadialGradient(x, y, 0, x, y, r)
      patch.addColorStop(0, i % 2 ? 'rgba(24,28,24,.34)' : 'rgba(92,98,78,.2)')
      patch.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = patch
      g.fillRect(x - r, y - r, r * 2, r * 2)
    }
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = random() < 0.5 ? 'rgba(0,0,0,.13)' : 'rgba(214,216,196,.07)'
      g.fillRect(random() * size, random() * size, size * 0.0016, size * 0.0016)
    }
    // Scratches from years in a pocket.
    for (let i = 0; i < 130; i++) {
      const [x, y, way, far] = [random() * size, random() * size, random() * Math.PI, size * (0.008 + random() * 0.045)]
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x + Math.cos(way) * far, y + Math.sin(way) * far)
      g.lineWidth = size * 0.0007
      g.strokeStyle = i % 4 ? 'rgba(206,208,188,.2)' : 'rgba(12,14,12,.4)'
      g.stroke()
    }
  },
  side: { roughness: 0.86, metalness: 0, envMapIntensity: 0.4 },
  edge: { color: '#7E8471', roughness: 0.8, metalness: 0.05, envMapIntensity: 0.45 },
  light: { key: '#EAF2F2', fill: '#7D8C8A', rim: '#A9C6CC' },
}
export const skinOf = (theme: string): Skin => (theme === 'last-standing' ? field : emerald)

/** Columns of cells on the sheet of numbers. Each side of the die has a cell. */
export const gridOf = (kind: number) => Math.ceil(Math.sqrt(kind))
/** How large a side is drawn in its cell, so that the corners stay inside. */
export function reachOf(kind: number): number {
  const { center, corners } = shapeOf(kind).sides[0]
  return Math.max(...corners.map((p) => Math.hypot(p[0] - center[0], p[1] - center[1], p[2] - center[2]))) * 1.04
}

/** One sheet with every number of a die, each one drawn upright in its own cell. */
export function sheetOf(kind: number, skin: Skin): Texture {
  const grid = gridOf(kind)
  const cell = grid > 3 ? 256 : 320
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = grid * cell
  const g = canvas.getContext('2d')!
  skin.ground(g, canvas.width, seeded(kind * 97))
  const reach = reachOf(kind)
  g.textAlign = 'center'
  for (const { value, inner } of shapeOf(kind).sides) {
    const { text, line } = label(kind, value)
    const radius = (inner / reach) * (cell / 2)
    const x = ((value - 1) % grid + 0.5) * cell
    const y = (Math.floor((value - 1) / grid) + 0.5) * cell
    let size = radius * (kind === 6 ? 1.45 : kind === 20 || kind === 8 ? 1.7 : 1.5)
    g.font = skin.font.replace('{size}', String(size))
    // Two digits have to fit as well as one.
    const most = radius * (kind === 20 ? 1.72 : 1.5)
    const wide = g.measureText(text).width
    if (wide > most) { size *= most / wide; g.font = skin.font.replace('{size}', String(size)) }
    const m = g.measureText(text)
    const base = y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2
    // Cut into the surface: a dark edge above, light in the cut.
    g.fillStyle = 'rgba(0,0,0,.55)'
    g.fillText(text, x, base - size * 0.025)
    g.fillStyle = skin.digits
    g.fillText(text, x, base)
    if (line) {
      const w = m.width * 0.8
      g.fillRect(x - w / 2, base + m.actualBoundingBoxDescent + size * 0.07, w, size * 0.065)
    }
  }
  const sheet = new CanvasTexture(canvas)
  sheet.colorSpace = SRGBColorSpace
  sheet.anisotropy = 4
  return sheet
}

export const materialsOf = (skin: Skin, sheet: Texture, room: Texture) => [
  new MeshStandardMaterial({ map: sheet, envMap: room, ...skin.side }),
  new MeshStandardMaterial({ envMap: room, ...skin.edge, color: new Color(skin.edge.color) }),
]
