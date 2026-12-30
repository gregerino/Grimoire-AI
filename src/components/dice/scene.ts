// Draws a throw on one transparent surface. Pixels on the page are units in
// the scene, so the dice land exactly where the text has made room for them.
import {
  AmbientLight, BufferGeometry, CanvasTexture, DirectionalLight, Float32BufferAttribute, Group, HemisphereLight, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, PMREMGenerator, PointLight, Scene,
  WebGLRenderer, type MeshStandardMaterial, type Texture,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { Throw } from '@/games/dice'

import { pathOf, poseAt, type Path } from './motion'
import { add, cross, dot, shapeOf, sub, times, unit, type Vec } from './shapes'
import { gridOf, materialsOf, reachOf, sheetOf, skinOf, type Skin } from './skins'
import { staggerOf, type Area, type Layout, type Times } from './timeline'

const DISTANCE = 1500
/** How much of each side is left when its edges are cut off. */
const CUT = 0.945

/** The body with flattened edges and corners. Group 0 has the numbers, group 1 the edges. */
export function bodyOf(kind: number): BufferGeometry {
  const { sides } = shapeOf(kind)
  const grid = gridOf(kind)
  const reach = reachOf(kind)
  const at: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const inset = sides.map((s) => s.corners.map((p) => add(s.center, times(sub(p, s.center), CUT))))
  const fan = (points: Vec[], normal: Vec, uv: (p: Vec) => [number, number]) => {
    for (let i = 1; i < points.length - 1; i++) for (const p of [points[0], points[i], points[i + 1]]) { at.push(...p); normals.push(...normal); uvs.push(...uv(p)) }
  }
  sides.forEach((s, i) => {
    const right = cross(s.up, s.normal)
    const column = (s.value - 1) % grid
    const row = Math.floor((s.value - 1) / grid)
    fan(inset[i], s.normal, (p) => {
      const d = sub(p, s.center)
      return [(column + 0.5 + dot(d, right) / reach / 2) / grid, 1 - (row + 0.5 - dot(d, s.up) / reach / 2) / grid]
    })
  })
  const numbers = at.length / 3
  const edge = (points: Vec[]) => {
    const middle = times(points.reduce(add), 1 / points.length)
    let normal = unit(cross(sub(points[1], points[0]), sub(points[2], points[0])))
    let list = points
    if (dot(normal, middle) < 0) { normal = times(normal, -1); list = [...points].reverse() }
    fan(list, normal, () => [0, 0])
  }
  const same = (a: Vec, b: Vec) => Math.hypot(...sub(a, b)) < 1e-5
  const corners: Vec[] = []
  sides.forEach((s, i) => s.corners.forEach((p, k) => {
    if (!corners.some((c) => same(c, p))) corners.push(p)
    const q = s.corners[(k + 1) % s.corners.length]
    for (let j = i + 1; j < sides.length; j++) {
      const a = sides[j].corners.findIndex((c) => same(c, p))
      const b = sides[j].corners.findIndex((c) => same(c, q))
      if (a >= 0 && b >= 0) edge([inset[i][k], inset[i][(k + 1) % s.corners.length], inset[j][b], inset[j][a]])
    }
  }))
  for (const c of corners) {
    const out = unit(c)
    const x = unit(cross(Math.abs(out[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], out))
    const y = cross(out, x)
    const angle = (p: Vec) => Math.atan2(dot(p, y), dot(p, x))
    edge(sides.flatMap((s, i) => s.corners.flatMap((p, k) => (same(p, c) ? [inset[i][k]] : []))).sort((a, b) => angle(a) - angle(b)))
  }
  const body = new BufferGeometry()
  body.setAttribute('position', new Float32BufferAttribute(at, 3))
  body.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  body.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  body.addGroup(0, numbers, 0)
  body.addGroup(numbers, at.length / 3 - numbers, 1)
  return body
}

function blob(): Texture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const g = canvas.getContext('2d')!
  const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  fade.addColorStop(0, 'rgba(0,0,0,.85)')
  fade.addColorStop(0.45, 'rgba(0,0,0,.5)')
  fade.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = fade
  g.fillRect(0, 0, 128, 128)
  return new CanvasTexture(canvas)
}

interface Body { mesh: Mesh<BufferGeometry, MeshStandardMaterial[]>; shadow: Mesh<PlaneGeometry, MeshBasicMaterial>; path: Path; spot: { x: number; y: number }; radius: number; delay: number; counts: boolean; still: boolean }

export class DiceScene {
  readonly theme: string
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(30, 1, 100, 4000)
  private skin: Skin
  private kinds = new Map<number, { body: BufferGeometry; sheet: Texture }>()
  private round = new PlaneGeometry(1, 1)
  private shade = blob()
  private group = new Group()
  private glint: PointLight
  private flash: DirectionalLight
  private room: Texture
  private bodies: Body[] = []
  private area: Area = { width: 1, height: 1 }
  private times: Times | null = null
  private success: boolean | null = null
  private gone = false
  private warm: Mesh[] = []

  /** Throws when the browser cannot draw in 3D. */
  constructor(canvas: HTMLCanvasElement, theme: string) {
    this.theme = theme
    this.skin = skinOf(theme)
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
    this.renderer.setClearColor(0, 0)
    const maker = new PMREMGenerator(this.renderer)
    const room = new RoomEnvironment()
    this.room = maker.fromScene(room, 0.04).texture
    room.dispose()
    maker.dispose()
    const { key, fill, rim } = this.skin.light
    const main = new DirectionalLight(key, 3.1)
    main.position.set(-0.95, 1.25, 0.75)
    const back = new DirectionalLight(rim, 1.1)
    back.position.set(1, -0.3, 0.5)
    this.flash = new DirectionalLight('#ffffff', 0)
    this.flash.position.set(0.2, 0.6, 1)
    this.glint = new PointLight(rim, 0, 0, 0)
    this.scene.add(new HemisphereLight(fill, '#1a1a18', 0.7), new AmbientLight('#ffffff', 0.35), main, back, this.flash, this.glint, this.group)
  }

  /** Makes the shapes and sheets ahead of the first throw, and lets the graphics card prepare. */
  async prepare(kinds: number[]) {
    await document.fonts?.load(this.skin.font.replace('{size}', '40'), '0123456789').catch(() => {})
    // These are kept: without a material that uses them, the programs on the
    // graphics card are thrown away and made again in the middle of the first throw.
    const { body, sheet } = this.kind(kinds[0])
    this.warm = [new Mesh(body, materialsOf(this.skin, sheet, this.room)), new Mesh(this.round, this.shadow())]
    this.resize({ width: 64, height: 64 })
    this.warm.forEach((m) => m.scale.setScalar(20))
    this.scene.add(...this.warm)
    await this.renderer.compileAsync(this.scene, this.camera)
    if (this.gone) return
    this.renderer.render(this.scene, this.camera)
    this.scene.remove(...this.warm)
    this.renderer.clear()
    void this.prepareRest(kinds.slice(1))
  }
  /** The less likely dice are made in the gaps, never during a throw. */
  private async prepareRest(kinds: number[]) {
    for (const kind of kinds) {
      do await new Promise((go) => setTimeout(go, 150)); while (this.times)
      if (this.gone) return
      this.renderer.initTexture(this.kind(kind).sheet)
    }
  }
  private shadow() { return new MeshBasicMaterial({ map: this.shade, transparent: true, depthWrite: false }) }
  private kind(kind: number) {
    let made = this.kinds.get(kind)
    if (!made) this.kinds.set(kind, (made = { body: bodyOf(kind), sheet: sheetOf(kind, this.skin) }))
    return made
  }

  private resize(area: Area) {
    this.area = area
    const phone = area.width < 640
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, phone ? 1.75 : 2))
    this.renderer.setSize(area.width, area.height, false)
    this.camera.aspect = area.width / area.height
    this.camera.fov = (Math.atan(area.height / 2 / DISTANCE) * 360) / Math.PI
    this.camera.position.z = DISTANCE
    this.camera.updateProjectionMatrix()
  }

  start(cast: Throw, layout: Layout, area: Area, times: Times, random: () => number = Math.random) {
    this.clear()
    this.resize(area)
    this.times = times
    this.success = cast.success
    const stagger = staggerOf(cast.dice.length)
    layout.spots.forEach((spot, i) => {
      const die = cast.dice[i]
      const { body, sheet } = this.kind(die.sides)
      const mesh = new Mesh(body, materialsOf(this.skin, sheet, this.room))
      const radius = (spot.size / 2) * shapeOf(die.sides).scale
      mesh.scale.setScalar(radius)
      const shadow = new Mesh(this.round, this.shadow())
      this.group.add(shadow, mesh)
      this.bodies.push({ mesh, shadow, path: pathOf(die.sides, die.value, random), spot: { x: spot.x - area.width / 2, y: area.height / 2 - spot.y }, radius, delay: i * stagger, counts: die.counts, still: !!die.earlier })
    })
  }

  /** Where each die is on the page right now, so that it can be pressed. */
  spots(): { x: number; y: number }[] {
    return this.bodies.map((b) => ({ x: b.mesh.position.x + this.area.width / 2, y: this.area.height / 2 - b.mesh.position.y }))
  }

  /** `now` is the time since the throw began, in milliseconds. */
  draw(now: number) {
    const { times } = this
    if (!times) return
    const spread = this.bodies.length > 1 ? this.bodies[this.bodies.length - 1].delay : 0
    const length = Math.max(1, times.land - spread)
    let tip = 0
    for (const b of this.bodies) {
      const pose = poseAt(b.path, b.still ? 1 : (now - b.delay) / length)
      const from = this.area.width / 2 + b.radius * 1.4 - b.spot.x
      const x = b.spot.x + pose.x * from
      const y = b.spot.y + pose.drift * b.radius
      b.mesh.position.set(x, y + pose.lift * b.radius, 0)
      b.mesh.quaternion.copy(pose.turn)
      // The shadow stays on the ground, and gathers where the die touches it.
      const near = 1 / (1 + pose.lift * 1.5)
      b.shadow.position.set(x + b.radius * (0.1 + pose.lift * 0.25), y - b.radius * 0.92, -b.radius * 1.3)
      b.shadow.scale.set(b.radius * (2.7 - near * 0.4), b.radius * (1.15 - near * 0.25), 1)
      b.shadow.material.opacity = 0.2 + 0.72 * near * near
      if (pose.tip > tip) { tip = pose.tip; this.glint.position.set(x + b.radius * (1.6 - pose.tip * 1.8), y + b.radius * 1.1, b.radius * 1.9) }
      if (!b.counts && now >= times.land) {
        const dim = Math.min(1, (now - times.land) / 160)
        b.mesh.material.forEach((m, i) => m.color.set(i ? this.skin.edge.color : '#ffffff').multiplyScalar(1 - dim * 0.68))
        b.shadow.material.opacity *= 1 - dim * 0.6
      }
    }
    const dnd = this.theme !== 'last-standing'
    this.glint.intensity = tip * (dnd ? 5 : 1.6)
    // A short, cold change of light tells the outcome in Last Standing. In D&D it is softer.
    const since = now - times.outcome
    const lit = this.success !== null && times.outcome > 0 && since >= 0 ? Math.exp(-since / (dnd ? 260 : 90)) : 0
    this.flash.intensity = lit * (this.success ? (dnd ? 1.6 : 4.2) : dnd ? 0 : 0.8)
    this.flash.color.set(this.success ? (dnd ? '#FFE2A8' : '#E3F6FF') : '#FF8F78')
    this.renderer.render(this.scene, this.camera)
  }

  clear() {
    for (const b of this.bodies) {
      this.group.remove(b.mesh, b.shadow)
      b.mesh.material.forEach((m) => m.dispose())
      b.shadow.material.dispose()
    }
    this.bodies = []
    this.times = null
    this.renderer.clear()
  }

  dispose() {
    this.gone = true
    this.clear()
    for (const m of this.warm) [m.material].flat().forEach((one) => one.dispose())
    for (const { body, sheet } of this.kinds.values()) { body.dispose(); sheet.dispose() }
    this.kinds.clear()
    this.round.dispose()
    this.shade.dispose()
    this.room.dispose()
    this.renderer.dispose()
  }
}
