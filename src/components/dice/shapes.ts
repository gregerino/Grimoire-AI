// The bodies of the dice. Every value has a side of its own, with a direction
// out from the side and one for the top of the number. Nothing here draws.
export type Vec = [number, number, number]
export interface Side { value: number; normal: Vec; up: Vec; center: Vec; /** Counterclockwise, seen from outside. */ corners: Vec[]; /** From the center to the nearest edge. */ inner: number }
export interface Shape { sides: Side[]; /** Makes the kinds look equally large beside each other. */ scale: number }

export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const times = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k]
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const unit = (a: Vec): Vec => times(a, 1 / Math.hypot(...a))

const PHI = (1 + Math.sqrt(5)) / 2
const signs = [1, -1]
const turned = (list: Vec[]): Vec[] => list.flatMap(([x, y, z]): Vec[] => [[x, y, z], [z, x, y], [y, z, x]])
/** Two points and ten around the middle. The height is what makes each kite flat. */
function kites(): Vec[] {
  const low = (1 - Math.cos(Math.PI / 5)) / (1 + Math.cos(Math.PI / 5))
  return [[0, 0, 1], [0, 0, -1], ...Array.from({ length: 10 }, (_, i): Vec => [Math.cos(i * Math.PI / 5), Math.sin(i * Math.PI / 5), i % 2 ? low : -low])]
}
const CORNERS: Record<number, () => Vec[]> = {
  4: () => [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]],
  6: () => signs.flatMap((x) => signs.flatMap((y) => signs.map((z): Vec => [x, y, z]))),
  8: () => turned(signs.map((s): Vec => [s, 0, 0])),
  10: kites,
  12: () => [...CORNERS[6](), ...turned(signs.flatMap((a) => signs.map((b): Vec => [0, a / PHI, b * PHI])))],
  20: () => turned(signs.flatMap((a) => signs.map((b): Vec => [0, a, b * PHI]))),
}
const SCALE: Record<number, number> = { 4: 1.12, 6: 1.24, 8: 1.08, 10: 1.08, 12: 1.02, 20: 1 }

/** The flat sides around a set of points: every plane with all the points on one side of it. */
function flats(points: Vec[]): { normal: Vec; corners: Vec[] }[] {
  const found: { normal: Vec; corners: Vec[] }[] = []
  for (let a = 0; a < points.length; a++) for (let b = a + 1; b < points.length; b++) for (let c = b + 1; c < points.length; c++) {
    let normal = unit(cross(sub(points[b], points[a]), sub(points[c], points[a])))
    if (dot(normal, points[a]) < 0) normal = times(normal, -1)
    const far = dot(normal, points[a])
    if (points.some((p) => dot(normal, p) > far + 1e-6) || found.some((f) => dot(f.normal, normal) > 1 - 1e-6)) continue
    const corners = points.filter((p) => dot(normal, p) > far - 1e-6)
    const middle = times(corners.reduce(add), 1 / corners.length)
    const x = unit(sub(corners[0], middle))
    const y = cross(normal, x)
    const angle = (p: Vec) => Math.atan2(dot(sub(p, middle), y), dot(sub(p, middle), x))
    found.push({ normal, corners: corners.sort((p, q) => angle(p) - angle(q)) })
  }
  return found
}

function build(kind: number): Shape {
  const raw = CORNERS[kind]()
  const size = Math.max(...raw.map((p) => Math.hypot(...p)))
  const all = flats(raw.map((p) => times(p, 1 / size)))
  if (all.length !== kind) throw new Error(`A die with ${kind} sides got ${all.length}`)
  // Opposite sides add up to one more than the highest, as on a real die. The D4 has no opposites.
  const value = new Map<number, number>()
  all.forEach((f, i) => {
    if (value.has(i)) return
    const across = all.findIndex((g) => dot(f.normal, g.normal) < -1 + 1e-6)
    const next = across < 0 ? value.size + 1 : value.size / 2 + 1
    const shown = across >= 0 && next % 2 === 0 ? kind + 1 - next : next
    value.set(i, shown)
    if (across >= 0) value.set(across, kind + 1 - shown)
  })
  return {
    scale: SCALE[kind],
    sides: all.map(({ normal, corners }, i): Side => {
      const middle = times(corners.reduce(add), 1 / corners.length)
      // A corner is up, the sharp one on a D10. On a D6 it is an edge.
      const top = kind === 6 ? times(add(corners[0], corners[1]), 0.5) : corners.reduce((best, p) => (Math.hypot(...sub(p, middle)) > Math.hypot(...sub(best, middle)) + 1e-6 ? p : best))
      const up = unit(sub(top, middle))
      // The wide part of a kite is below the middle of its corners.
      const center = kind === 10 ? add(middle, times(up, -0.06)) : middle
      const inner = Math.min(...corners.map((p, at) => {
        const edge = unit(sub(corners[(at + 1) % corners.length], p))
        const out = sub(center, p)
        return Math.hypot(...sub(out, times(edge, dot(out, edge))))
      }))
      return { value: value.get(i)!, normal, up, center, corners, inner }
    }).sort((a, b) => a.value - b.value),
  }
}
const made = new Map<number, Shape>()
export function shapeOf(kind: number): Shape {
  if (!CORNERS[kind]) throw new Error(`No die has ${kind} sides`)
  let shape = made.get(kind)
  if (!shape) made.set(kind, (shape = build(kind)))
  return shape
}
/** 6 and 9 get a line under them where a die has both. */
export const label = (kind: number, value: number) => ({ text: String(value), line: kind > 8 && (value === 6 || value === 9) })
