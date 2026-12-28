// The pictures that come with the game. The motif follows what is known about
// the place and stays the same until the survivor moves on.
export const MOTIFS = ['sparvagn', 'terminal', 'skogen', 'karantan', 'skyddsrum'] as const
export type Motif = (typeof MOTIFS)[number]

export const MOTIF_POSITION: Record<Motif | 'omslag', string> = { sparvagn: '82% 50%', terminal: '87% 50%', skogen: '80% 50%', karantan: '81% 50%', skyddsrum: '84% 50%', omslag: '50% 50%' }

export const motifFile = (motif: Motif | 'omslag', width: 360 | 960 | 'full') => `/games/last-standing/${motif}${width === 'full' ? '' : `-${width}`}.webp`
export const isMotif = (value: unknown): value is Motif => MOTIFS.includes(value as Motif)

const BY_TYPE: Record<string, Motif> = { city: 'sparvagn', region: 'skogen', village: 'sparvagn', wilderness: 'skogen', forest: 'skogen', sea: 'skogen', building: 'terminal', ruin: 'terminal', dungeon: 'terminal', fort: 'karantan', temple: 'terminal' }
export const motifFor = (locationType: string | undefined, safe: boolean): Motif => (safe ? 'skyddsrum' : BY_TYPE[locationType ?? ''] ?? 'sparvagn')
