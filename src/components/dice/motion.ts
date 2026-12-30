// The path of one die: in from the right, over a few edges, two lower bounces,
// and a tip over the last edge onto the side the game has already decided.
import { Matrix4, Quaternion, Vector3 } from 'three'
import { cross, shapeOf, type Vec } from './shapes'

const vec = (v: Vec) => new Vector3(...v)
/** The side that counts leans back a little, so the die looks solid while the number stays upright. */
const LEAN = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.15).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -0.13))

/** The turn that puts one value toward the camera with its number upright. */
export function restingTurn(kind: number, value: number): Quaternion {
  const side = shapeOf(kind).sides.find((s) => s.value === value)
  if (!side) throw new Error(`A die with ${kind} sides has no ${value}`)
  const own = new Matrix4().makeBasis(vec(cross(side.up, side.normal)), vec(side.up), vec(side.normal))
  return LEAN.clone().multiply(new Quaternion().setFromRotationMatrix(own).invert())
}

// Contacts with the ground, as shares of the way to rest. The height of each
// bounce follows from its length, as it does for anything that falls.
const CONTACTS = [-0.12, 0.2, 0.5, 0.69, 0.8]
const FALL = 37
/** Turning speed between the contacts. Each one takes some of it. */
const SPIN = [21, 16.5, 10, 6]
/** The angle where the die stands on its last edge. */
const EDGE = 0.6

export interface Path { turn: Quaternion; from: { x: number; drift: number }; axis: Vector3; second: Vector3; spin: number; twist: number }
/** `random` gives numbers from 0 to 1. Two throws of the same value should not look the same. */
export function pathOf(kind: number, value: number, random: () => number): Path {
  const between = (a: number, b: number) => a + (b - a) * random()
  return {
    turn: restingTurn(kind, value),
    from: { x: between(0.94, 1.08), drift: between(-0.35, 0.35) },
    // Rolls the way it travels: to the left, seen from above and from the side at once.
    axis: new Vector3(between(-0.3, 0.3), -1, between(0.35, 0.75)).normalize(),
    second: new Vector3(1, between(-0.4, 0.4), between(-0.3, 0.3)).normalize(),
    spin: between(0.92, 1.12),
    twist: between(1.6, 3) * (random() < 0.5 ? -1 : 1),
  }
}

export interface Pose { /** From 1 where it enters to 0 where it lies. */ x: number; /** Height above the ground, in radii. */ lift: number; drift: number; turn: Quaternion; /** 1 while the last edge is passed, for the light. */ tip: number }

const ease = (p: number) => p * p * (3 - 2 * p)
/** The angle left to turn. Even between contacts, then over the edge with a small sway. */
function left(at: number, spin: number): number {
  const last = CONTACTS[4]
  if (at < last) {
    let angle = EDGE
    for (let i = 3; i >= 0; i--) {
      const [a, b] = [Math.max(at, CONTACTS[i]), CONTACTS[i + 1]]
      if (b > a) angle += (b - a) * SPIN[i] * spin
      if (at >= CONTACTS[i]) break
    }
    return angle
  }
  const p = (at - last) / (1 - last)
  // Slow on the edge, fast down, a little too far and back.
  if (p < 0.3) return EDGE * (1 - 0.22 * Math.sin((p / 0.3) * Math.PI / 2))
  if (p < 0.72) { const q = (p - 0.3) / 0.42; return EDGE * 0.78 * (1 - q * q * (2.4 - 1.4 * q)) - 0.075 * ease(q) }
  const q = (p - 0.72) / 0.28
  return -0.075 * (1 - ease(q)) * Math.cos(q * Math.PI * 0.9)
}

/** `at` runs from 0, where the die comes in, to 1, where it has come to rest. */
export function poseAt(path: Path, at: number): Pose {
  if (at >= 1) return { x: 0, lift: 0, drift: 0, turn: path.turn.clone(), tip: 0 }
  const now = Math.max(0, at)
  const gone = Math.min(1, now / 0.9)
  let lift = 0
  for (let i = 0; i < 4; i++) if (now < CONTACTS[i + 1]) { lift = FALL * (now - CONTACTS[i]) * (CONTACTS[i + 1] - now); break }
  const angle = left(now, path.spin)
  // The die rises a little when it stands on an edge.
  const last = CONTACTS[4]
  if (now >= last) lift = 0.1 * Math.abs(angle) / EDGE
  else if (now > CONTACTS[3]) lift += 0.1 * (now - CONTACTS[3]) / (last - CONTACTS[3])
  // The other axis is still before the last edge, so that the die falls one way only.
  const calm = now < last ? path.twist * ((last - now) / last) ** 1.8 : 0
  const turn = new Quaternion().setFromAxisAngle(path.axis, angle)
    .multiply(new Quaternion().setFromAxisAngle(path.second, calm)).multiply(path.turn)
  const p = (now - last) / (1 - last)
  return { x: (1 - gone) ** 2.1 * path.from.x, lift, drift: path.from.drift * (1 - ease(gone)), turn, tip: p > 0.2 && p < 0.95 ? Math.sin(((p - 0.2) / 0.75) * Math.PI) : 0 }
}
/** The first two contacts, for the sound. */
export const IMPACTS = [CONTACTS[1], CONTACTS[2]]
