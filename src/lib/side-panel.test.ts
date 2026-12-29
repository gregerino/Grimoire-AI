import { describe, expect, it } from 'vitest'
import { back, close, closedSide, openHome, openTab, previousOf, push, setQuery, topOf } from './side-panel'

const person = { kind: 'person', id: 'n1' } as const
const place = { kind: 'place', id: 'p1' } as const

describe('the way through the side panel', () => {
  it('leads from a name in the story to the card, and back to the list of people', () => {
    const side = push(closedSide, person)
    expect([side.open, side.tab, topOf(side).view]).toEqual([true, 'world', person])
    expect(previousOf(side)!.view).toEqual({ kind: 'home', section: 'people' })
  })

  it('goes search, person, place and back to the same search in the first tab', () => {
    let side = setQuery(openTab(closedSide, 'journal'), 'chains')
    side = push(push(side, person), place)
    expect([side.tab, topOf(side).view, topOf(side).query]).toEqual(['world', place, ''])
    side = back(side)
    expect(topOf(side).view).toEqual(person)
    side = back(side)
    expect([side.tab, topOf(side).view.kind, topOf(side).query]).toEqual(['journal', 'home', 'chains'])
    // The other tab starts over instead of leading back into the search twice.
    expect(topOf(openTab(side, 'world')).view.kind).toBe('home')
  })

  it('keeps each tab where it was when switching between them', () => {
    const card = push(openTab(closedSide, 'world'), person)
    const there = openTab(card, 'journal')
    expect(topOf(there).view.kind).toBe('home')
    expect(topOf(openTab(there, 'world')).view).toEqual(person)
  })

  it('does not stack the same card twice, and stops at the first step', () => {
    const side = push(push(openTab(closedSide, 'world'), person), person)
    expect(side.stacks.world).toHaveLength(2)
    const first = back(side)
    expect(back(first)).toBe(first)
  })

  it('starts over when it has been closed', () => {
    const side = close(setQuery(push(openHome(closedSide, 'world', 'groups'), person), 'word'))
    expect([side.open, side.tab, side.stacks.world.length, topOf(side).query]).toEqual([false, 'world', 1, ''])
  })
})
