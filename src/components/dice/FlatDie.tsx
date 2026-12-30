import type { Die } from '@/games/dice'
import { label } from './shapes'

const round = (n: number, r: number, turn = -90) => Array.from({ length: n }, (_, i) => { const a = ((turn + (i * 360) / n) * Math.PI) / 180; return `${50 + r * Math.cos(a)},${50 + r * Math.sin(a)}` }).join(' ')
const OUTLINE: Record<number, string> = { 4: '50,8 96,88 4,88', 6: '12,12 88,12 88,88 12,88', 8: '50,2 94,50 50,98 6,50', 10: '50,2 97,42 97,60 50,98 3,60 3,42', 12: round(10, 48), 20: round(6, 49) }
const FRONT: Record<number, string> = { 8: '50,2 94,68 6,68', 10: '50,2 80,58 50,74 20,58', 12: round(5, 31), 20: '50,18 82,72 18,72' }
const MIDDLE: Record<number, number> = { 4: 64, 8: 48, 10: 50, 20: 55 }

/** A die that lies still, for when nothing should move or the browser cannot draw in 3D. */
export function FlatDie({ die, theme }: { die: Die; theme: string }) {
  const field = theme === 'last-standing'
  const { text, line } = label(die.sides, die.value)
  const size = die.sides === 6 ? 54 : die.sides === 12 ? 34 : 30
  const y = MIDDLE[die.sides] ?? 50
  const edge = field ? '#7E8471' : '#B08B4F'
  return (
    <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
      <polygon points={OUTLINE[die.sides]} fill={field ? '#2E342B' : '#08382B'} stroke={edge} strokeWidth="1.6" strokeLinejoin="round" />
      {FRONT[die.sides] && <polygon points={FRONT[die.sides]} fill={field ? '#3B4236' : '#0A4A37'} stroke={edge} strokeWidth="1.2" strokeLinejoin="round" />}
      <text x="50" y={y} textAnchor="middle" dominantBaseline="central" fontSize={size} fontWeight="700" fill={field ? '#EFEBDD' : '#F8EFD9'} className="font-display">{text}</text>
      {line && <rect x="42" y={y + size * 0.5} width="16" height="2" fill={field ? '#EFEBDD' : '#F8EFD9'} />}
    </svg>
  )
}
