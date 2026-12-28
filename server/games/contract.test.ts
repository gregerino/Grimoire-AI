// @vitest-environment node
// What every game must fulfil. A new game is covered as soon as it is
// registered; if something is missing, this says what.
import { existsSync, readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import { GAMES, findGame, gameOrNull } from '../../src/games/registry'
import type { Campaign } from '../../src/types/database'
import { gameModule } from './index'

const css = readFileSync('src/themes.css', 'utf8')
/** Every variable a theme sets. */
const variables = (name: string) => {
  const at = css.search(new RegExp(`\\[data-theme=['"]${name}['"]\\]`))
  return at < 0 ? [] : [...css.slice(css.indexOf('{', at), css.indexOf('}', at)).matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]).sort()
}
const campaign = (system_id: string, ruleset_version: string) => ({ id: 'c', name: 'Test', system_id, ruleset_version, game_settings: {} }) as unknown as Campaign

describe.each(GAMES.map((g) => [g.id, g] as const))('%s', (id, game) => {
  const server = gameModule(campaign(id, game.rulesets[0].id))
  it('has a stable id, a version and everything the pages show', () => {
    expect(id).toMatch(/^[a-z][a-z0-9-]*$/)
    expect(GAMES.filter((g) => g.id === id)).toHaveLength(1)
    expect(game.rulesets.length).toBeGreaterThan(0)
    for (const text of [game.tagline, game.exampleRoll, game.terms.newCampaign, game.terms.diary, game.terms.firstCharacter, game.terms.character, game.terms.begin, game.terms.resume, game.terms.readDiary]) {
      expect(text).toHaveLength(2)
      expect(text.every((t) => t.length > 0)).toBe(true)
    }
    expect(existsSync(`public${game.cover}`)).toBe(true)
    expect(variables(game.theme).length).toBeGreaterThan(10)
    // The same variables everywhere, so nothing leaks from one theme to another.
    expect(variables(game.theme)).toEqual(variables('neutral'))
  })
  it('has a server part of its own, with an engine if the app keeps the rules', () => {
    expect(server.info.id).toBe(id)
    expect(!!server.engine).toBe(game.features.includes('rule-engine'))
  })
  it.each(['sv', 'en'] as const)('speaks only of itself to the model (%s)', (language) => {
    const text = server.instructions(language)
    expect(text.length).toBeGreaterThan(200)
    for (const other of GAMES) if (other.id !== id) expect(text).not.toContain(other.name)
  })
  it('refuses a version it does not know', () => {
    expect(gameOrNull({ system_id: id, ruleset_version: 'does-not-exist' })).toBeNull()
    expect(() => gameModule(campaign(id, 'does-not-exist'))).toThrow()
  })
  it('marks house rules, and gives a page for every rule from the book', () => {
    for (const rule of game.optionalRules) expect(rule.houseRule ? rule.page === null : typeof rule.page === 'number', rule.id).toBe(true)
  })
})

it('an unknown game is never another game', () => {
  expect(findGame('space-opera')).toBeNull()
  expect(() => gameModule(campaign('space-opera', '1'))).toThrow()
})
