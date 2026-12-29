// Where the player is in the side panel, and the way back. Pure functions, so
// the rules can be tested without a page.

export const SIDE_TABS = ['journal', 'world', 'party'] as const
export type SideTab = (typeof SIDE_TABS)[number]
export type SideView =
  | { kind: 'home'; section?: string }
  /** `party`: opened from the group, where the way back leads. It is the same card. */
  | { kind: 'person'; id: string; party?: boolean }
  | { kind: 'place'; id: string }
  /** Something to say to a companion. */
  | { kind: 'instruct'; id: string }
  /** What the group, or one person in it, has been through. */
  | { kind: 'history'; id: string | null }
  | { kind: 'note'; id: string; edit?: boolean }
  | { kind: 'quest' | 'goal'; id: string | null; draft?: string }
  /** The free page: one long text. */
  | { kind: 'page' }

/** One step on the way. The search words belong to the step, so going back shows them again. */
export interface Frame { key: number; tab: SideTab; view: SideView; query: string }
export interface Side {
  open: boolean
  tab: SideTab
  /** Each tab has its own way back. A step may have begun in the other tab. */
  stacks: Record<SideTab, Frame[]>
  next: number
}

const MAX_STEPS = 30
const home = (tab: SideTab, key: number, section?: string): Frame => ({ key, tab, view: { kind: 'home', ...(section && { section }) }, query: '' })

const starts = (from: number) => Object.fromEntries(SIDE_TABS.map((tab, i) => [tab, [home(tab, from + i)]])) as Side['stacks']

export const closedSide: Side = { open: false, tab: 'journal', stacks: starts(0), next: SIDE_TABS.length }

export const topOf = (side: Side): Frame => side.stacks[side.tab].at(-1)!
export const previousOf = (side: Side): Frame | null => side.stacks[side.tab].at(-2) ?? null
const same = (a: SideView, b: SideView) => a.kind === b.kind && ('id' in a ? a.id : null) === ('id' in b ? b.id : null) && a.kind !== 'home'

/** Shows a tab where it was left. */
export const openTab = (side: Side, tab: SideTab): Side => ({ ...side, open: true, tab })

/** The start of a tab, with one of its sections in view. */
export const openHome = (side: Side, tab: SideTab, section?: string): Side =>
  ({ ...side, open: true, tab, next: side.next + 1, stacks: { ...side.stacks, [tab]: [home(tab, side.next, section)] } })

const tabOf = (view: SideView): SideTab => {
  if (view.kind === 'instruct' || view.kind === 'history' || (view.kind === 'person' && view.party)) return 'party'
  return view.kind === 'person' || view.kind === 'place' ? 'world' : 'journal'
}

/** One step deeper. From a closed panel the way back is the list the thing belongs to. */
export function push(side: Side, view: SideView): Side {
  const tab = tabOf(view)
  const before = side.open ? side.stacks[side.tab]
    : [home(tab, side.next, tab === 'party' ? undefined : view.kind === 'person' ? 'people' : view.kind === 'place' ? 'places' : undefined)]
  const top = before.at(-1)!
  if (side.open && !top.query && same(top.view, view)) {
    // The same card again: nothing to go back through, but a new wish such as editing counts.
    return { ...side, tab, stacks: { ...side.stacks, [tab]: [...before.slice(0, -1), { ...top, view }] } }
  }
  const frame: Frame = { key: side.next + 1, tab, view, query: '' }
  return { open: true, tab, next: side.next + 2, stacks: { ...side.stacks, [tab]: [...before, frame].slice(-MAX_STEPS) } }
}

export function back(side: Side): Side {
  const left = side.stacks[side.tab].slice(0, -1)
  const top = left.at(-1)
  if (!top) return side
  // The step before may belong to the other tab, which then takes the whole way back with it.
  return { ...side, tab: top.tab, stacks: { ...side.stacks, ...(top.tab !== side.tab && { [side.tab]: [home(side.tab, side.next)] }), [top.tab]: left }, next: side.next + 1 }
}

export const setQuery = (side: Side, query: string): Side => {
  const stack = side.stacks[side.tab]
  return { ...side, stacks: { ...side.stacks, [side.tab]: [...stack.slice(0, -1), { ...stack.at(-1)!, query }] } }
}

/** Closed, each tab begins from its start the next time. */
export const close = (side: Side): Side => ({ ...closedSide, tab: side.tab, next: side.next + SIDE_TABS.length, stacks: starts(side.next) })

/** From this width the panel stands beside the story. Below it the story would be too narrow. */
export const SIDE_BY_SIDE = '(min-width: 60rem)'
