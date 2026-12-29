// @vitest-environment node
// The map from rules to pages and tests must stay true. The book itself is
// private, so only its hash is known here.
import { createHash } from 'crypto'
import { existsSync, readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import map from '../../docs/last-standing/regelkarta.json'

const tests = ['src/games/last-standing/engine.test.ts', 'src/games/last-standing/fellow.test.ts', 'server/routes/last-standing-turn.test.ts'].map((f) => readFileSync(f, 'utf8').replaceAll("\\'", "'")).join('\n')
const offsets = map.pageOffsets as [number, number, number][]

describe('the rule map', () => {
  it('covers every printed page once', () => {
    const pages = offsets.flatMap(([from, to]) => Array.from({ length: to - from + 1 }, (_, i) => from + i))
    expect(pages).toEqual(Array.from({ length: 120 }, (_, i) => i + 1))
    expect(offsets.at(-1)![1] + offsets.at(-1)![2]).toBe(map.pdfPages)
  })
  it.each(map.rules.map((r) => [r.id, r] as const))('%s has pages and tests that exist', (_, rule) => {
    expect(['auto', 'gm', 'house', 'remaining']).toContain(rule.status)
    if (rule.status === 'auto') expect(rule.pages.length).toBeGreaterThan(0)
    expect(rule.tests.length > 0).toBe(rule.status !== 'remaining')
    for (const name of rule.tests) expect(tests, name).toContain(name)
  })
  // Runs only where a private copy has been put. See docs/last-standing/guide.md.
  const book = 'private/last-standing/book.pdf'
  it.runIf(existsSync(book))('was made from this copy of the book', () => {
    expect(`sha256:${createHash('sha256').update(readFileSync(book)).digest('hex')}`).toBe(map.contentHash)
  })
})
