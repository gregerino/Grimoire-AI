import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { useTr } from '@/lib/i18n'
import { readLocal } from '@/lib/local'
import { useDiceStore, type Cast } from '@/stores/diceStore'
import { click } from './click'
import { FlatDie } from './FlatDie'
import type { DiceScene } from './scene'
import { DICE_SPEED_KEY, isPlain, layoutOf, MANY, timesOf, type DiceSpeed, type Layout, type Times } from './timeline'
import { isPair, outcomeText, resultText, shownText, spokenText } from './words'

interface Props {
  campaignId: string
  userId: string
  theme: string
  /** The dice most likely to be thrown first in this game. */
  kinds: number[]
  /** The free part of the page: from the top of one element to the top of the other. */
  top: RefObject<HTMLElement | null>
  floor: RefObject<HTMLElement | null>
}

/** Longer than this, and the result is shown without waiting for the 3D dice. */
const PATIENCE = 700
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Shows one throw at a time over the story. It takes no focus, moves nothing and decides nothing. */
export function DiceLayer({ campaignId, userId, theme, kinds, top, floor }: Props) {
  const tr = useTr()
  const cast = useDiceStore((s) => (s.campaignId === campaignId ? s.current : null))
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<Promise<DiceScene | null> | null>(null)
  const [spoken, setSpoken] = useState('')

  useEffect(() => {
    const { open, close } = useDiceStore.getState()
    open(campaignId)
    return () => close(campaignId)
  }, [campaignId])

  /** The 3D part is fetched once, after the page is up. Null means that it cannot be used. */
  const load = useCallback(() => (scene.current ??= (async () => {
    try {
      const { DiceScene: Scene } = await import('./scene')
      // The page may have been left while it was fetched.
      if (!canvas.current) return null
      const made = new Scene(canvas.current, theme)
      await made.prepare(kinds)
      return made
    } catch {
      return null
    }
  })()), [theme, kinds])
  useEffect(() => {
    if (calm() || readLocal<DiceSpeed>(userId, DICE_SPEED_KEY, 'normal') === 'off') return
    // After the page has been drawn and the first moment of reading has begun.
    const timer = setTimeout(() => {
      if (window.requestIdleCallback) window.requestIdleCallback(() => void load(), { timeout: 2000 })
      else void load()
    }, 1200)
    return () => clearTimeout(timer)
  }, [load, userId])
  useEffect(() => {
    const el = canvas.current
    // A lost surface is not used again: the results are shown lying still from then on.
    const lost = () => { scene.current = Promise.resolve(null) }
    el?.addEventListener('webglcontextlost', lost)
    return () => {
      el?.removeEventListener('webglcontextlost', lost)
      const old = scene.current
      scene.current = null
      void old?.then((s) => s?.dispose())
    }
  }, [])

  const tell = useCallback((c: Cast) => {
    setSpoken(tr(...spokenText(c)))
    useDiceStore.getState().settle(c.id)
  }, [tr])

  return (
    <>
      <p role="status" data-dice-status className="sr-only">{spoken}</p>
      <Stage cast={cast} canvas={canvas} load={load} theme={theme} userId={userId} top={top} floor={floor} onTold={tell} />
    </>
  )
}

interface StageProps extends Pick<Props, 'theme' | 'userId' | 'top' | 'floor'> {
  cast: Cast | null
  canvas: RefObject<HTMLCanvasElement | null>
  load: () => Promise<DiceScene | null>
  onTold: (cast: Cast) => void
}
/** Each step shows a little more than the one before. */
type Step = 'wait' | 'roll' | 'land' | 'sum' | 'outcome' | 'fade'
const ORDER: Step[] = ['wait', 'roll', 'land', 'sum', 'outcome', 'fade']
interface Show { id: string; step: Step; still: boolean; box: { left: number; top: number; width: number; height: number }; layout: Layout; times: Times }

function measure(top: HTMLElement | null, floor: HTMLElement | null) {
  const above = top?.getBoundingClientRect()
  const below = floor?.getBoundingClientRect()
  const left = Math.max(0, above?.left ?? 0)
  const width = Math.min(window.innerWidth - left, above?.width || window.innerWidth)
  const bottom = Math.min(window.innerHeight, below?.top || window.innerHeight)
  // With a keyboard open there is little room, so the throw may cover the row above.
  const start = Math.max(0, Math.min(above?.top ?? 0, bottom - 236))
  return { left, top: start, width, height: Math.max(180, bottom - start) }
}

function Stage({ cast, canvas, load, theme, userId, top, floor, onTold }: StageProps) {
  const tr = useTr()
  const [show, setShow] = useState<Show | null>(null)
  const targets = useRef<(HTMLDivElement | null)[]>([])
  const skip = useRef<() => void>(() => {})

  useLayoutEffect(() => {
    if (!cast) { skip.current = () => {}; return }
    let over = false
    let told = false
    let frame = 0
    let timers: ReturnType<typeof setTimeout>[] = []
    let drawing: DiceScene | null = null
    const later = (ms: number, run: () => void) => { timers.push(setTimeout(() => { if (!over) run() }, Math.max(0, ms))) }
    const speed = readLocal<DiceSpeed>(userId, DICE_SPEED_KEY, 'normal')
    const box = measure(top.current, floor.current)
    const layout = layoutOf(cast.dice, box)
    const to = (step: Step) => setShow((s) => s && s.id === cast.id && ORDER.indexOf(step) > ORDER.indexOf(s.step) ? { ...s, step } : s)
    const say = () => { if (!told) { told = true; onTold(cast) } }
    const end = () => { useDiceStore.getState().finish(cast.id) }
    const stop = () => { timers.forEach(clearTimeout); timers = []; cancelAnimationFrame(frame) }

    /** The whole result at once, without movement. */
    const still = () => {
      stop()
      drawing?.clear()
      drawing = null
      const times = timesOf(cast, 'normal', true)
      setShow({ id: cast.id, step: 'outcome', still: true, box, layout, times })
      say()
      later(times.fade, () => to('fade'))
      later(times.end, end)
    }
    const lost = () => { if (drawing) still() }
    const surface = canvas.current
    surface?.addEventListener('webglcontextlost', lost)

    const run = (made: DiceScene) => {
      const times = timesOf(cast, speed === 'fast' ? 'fast' : 'normal', false)
      drawing = made
      try {
        made.start(cast, layout, box, times)
        made.draw(0)
      } catch {
        return still()
      }
      setShow({ id: cast.id, step: 'roll', still: false, box, layout, times })
      const began = performance.now()
      let ahead = 0
      const draw = () => {
        if (over || !drawing) return
        const now = performance.now() - began + ahead
        made.draw(now)
        made.spots().forEach((p, i) => { const el = targets.current[i]; if (el) el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)` })
        if (now < times.end) frame = requestAnimationFrame(draw)
      }
      draw()
      const plan = (now: number) => {
        for (const step of ['land', 'sum', 'outcome'] as const) later(times[step] - now, () => to(step))
        later(times.settle - now, say)
        later(times.fade - now, () => to('fade'))
        later(times.end - now, end)
      }
      plan(0)
      import('./motion').then(({ IMPACTS }) => { if (!over && !ahead) IMPACTS.forEach((at, i) => later(at * times.land - (performance.now() - began), () => { if (!ahead) click(theme, i ? 0.45 : 1) })) }).catch(() => {})
      skip.current = () => {
        const now = performance.now() - began + ahead
        if (now >= times.settle) { stop(); return end() }
        // Straight to the finished result, which then stays as long as usual.
        ahead += times.settle - now
        stop()
        to('outcome')
        say()
        draw()
        later(times.fade - times.settle, () => to('fade'))
        later(times.end - times.settle, end)
      }
    }

    skip.current = () => (told ? (stop(), end()) : still())
    if (speed === 'off' || calm()) still()
    else {
      setShow({ id: cast.id, step: 'wait', still: false, box, layout, times: timesOf(cast, 'normal', false) })
      later(PATIENCE, () => { if (!drawing) still() })
      void load().then((made) => {
        if (over || told) return
        stop()
        if (made) run(made)
        else still()
      })
    }
    return () => {
      over = true
      stop()
      drawing?.clear()
      surface?.removeEventListener('webglcontextlost', lost)
    }
  }, [cast, load, onTold, canvas, userId, theme, top, floor])

  useEffect(() => {
    if (!cast) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return
      const el = e.target instanceof HTMLElement ? e.target : null
      // Escape belongs to what is being written, and to menus and dialogs that are open.
      if (el?.closest('input, textarea, select, [contenteditable="true"], [role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"]')) return
      if (document.querySelector('[role="menu"], [role="listbox"], [role="dialog"][aria-modal="true"]')) return
      e.preventDefault()
      e.stopPropagation()
      skip.current()
    }
    // First in line, so that a panel does not close from the same press.
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [cast])

  const now = cast && show?.id === cast.id ? show : null
  const at = now ? ORDER.indexOf(now.step) : -1
  const has = (step: Step) => at >= ORDER.indexOf(step)
  const result = cast && resultText(cast)
  const outcome = cast && outcomeText(cast)
  const field = theme === 'last-standing'
  const bonus = cast?.bonus.filter((b) => b.value !== 0) ?? []

  return (
    <div
      data-dice-layer={now ? now.step : 'empty'}
      className={`pointer-events-none fixed z-[55] overflow-hidden transition-opacity duration-150 ${now?.step === 'fade' ? 'opacity-0' : 'opacity-100'}`}
      style={now ? now.box : { left: 0, top: 0, width: 0, height: 0 }}
    >
      {now && (
        <div
          aria-hidden="true" className="dice-shade absolute"
          style={{ left: now.layout.x, top: (now.layout.top + now.layout.bottom) / 2 + 14, width: now.layout.width + 280, height: now.layout.bottom - now.layout.top + 260 }}
        />
      )}
      {cast && now && !field && cast.success && cast.crit === 'success' && has('outcome') && (
        <div aria-hidden="true" className="dice-crit absolute" style={{ left: now.layout.x, top: (now.layout.top + now.layout.bottom) / 2, width: now.layout.width + 150, height: now.layout.bottom - now.layout.top + 150 }} />
      )}
      <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 h-full w-full" style={{ visibility: now && !now.still && now.step !== 'wait' ? 'visible' : 'hidden' }} />
      {cast && now && (
        <div aria-hidden="true" className="absolute inset-0 select-none text-center text-parchment">
          <p className="dice-words absolute w-max max-w-[min(92%,34rem)] -translate-x-1/2 -translate-y-full truncate font-display text-xl leading-tight md:text-2xl" style={{ left: now.layout.x, top: Math.max(30, now.layout.top - 12) }}>{tr(...cast.title)}</p>
          {now.layout.spots.map((spot, i) => {
            const die = cast.dice[i]
            const marked = isPair(cast) && has('land')
            return (
              <div key={i} className="absolute" style={{ left: 0, top: 0 }}>
                <div className="absolute" style={{ transform: `translate(${spot.x}px, ${spot.y}px) translate(-50%, -50%)`, width: spot.size, height: spot.size }}>
                  {marked && die.counts && <div className={`absolute -inset-2 rounded-full ${field ? 'dice-counts-cold' : 'dice-counts-warm'}`} />}
                  {now.still && <div className={die.counts ? 'h-full' : 'h-full opacity-45'}><FlatDie die={die} theme={theme} /></div>}
                  {marked && die.counts && <span className="absolute left-1/2 top-full mt-1 -translate-x-1/2 dice-words text-sm font-semibold text-gold">{tr('Räknas', 'Counts')}</span>}
                </div>
                <div
                  ref={(el) => { targets.current[i] = el }} data-die
                  className="pointer-events-auto absolute cursor-pointer rounded-full"
                  style={{ width: spot.size, height: spot.size, transform: `translate(${spot.x}px, ${spot.y}px) translate(-50%, -50%)` }}
                  // The cursor stays where the player has it.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => skip.current()}
                />
              </div>
            )
          })}
          <div className="dice-words absolute flex w-max max-w-[94%] -translate-x-1/2 flex-col items-center leading-tight" style={{ left: now.layout.x, top: now.layout.bottom + (isPair(cast) ? 28 : 8) }}>
            {has('land') && isPlain(cast) && <p className="font-display text-2xl">{tr(...shownText(cast))}</p>}
            {has('land') && !isPlain(cast) && (now.layout.hidden > 0 || cast.dice.length > MANY || (!result && cast.dice.length > 1)) && <p className="max-w-full text-sm text-parchment-dark">{tr(...shownText(cast))}</p>}
            {has('sum') && result && <p className="font-display text-2xl tabular-nums md:text-3xl" data-dice-sum>{result}</p>}
            {has('sum') && bonus.length > 0 && <p className="max-w-full truncate text-sm text-parchment-dark">{bonus.map((b) => `${tr(...b.label)} ${b.value < 0 ? `−${-b.value}` : `+${b.value}`}`).join(', ')}</p>}
            {has('outcome') && outcome && (
              <p className={`text-xl font-semibold ${cast.success === false ? 'text-blood-light' : 'text-forest-light'} ${!field && cast.success && cast.crit === 'success' ? 'dice-shimmer' : ''}`} data-dice-outcome>{tr(...outcome)}</p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
