// Dice over the story, in both games. The rolls are made by the app and the
// server as usual; the ones handed straight to the layer are for its looks.
import type { Page } from '@playwright/test'
import type { Throw } from '../src/games/dice'
import { D, dagbok } from './panel'
import { expect, input, reply, reset, state, step, test, turn, USER, uuid } from './setup'
import { bothGames, DND, LS, lsPlay } from './survivor'

const dndPlay = `/campaign/${DND}/play`
const check = { check: { skill: 'instinct', difficulty: 'normal', reason: 'SECRET-REASON' } }
const waiting = (page: Page) => page.getByRole('group', { name: 'Väntande slag' })
const layer = (page: Page) => page.locator('[data-dice-layer]')
const gone = (page: Page) => expect(layer(page)).toHaveAttribute('data-dice-layer', 'empty', { timeout: 8000 })
const seen = (page: Page) => expect(layer(page)).not.toHaveAttribute('data-dice-layer', 'empty')
const spoken = (page: Page) => page.locator('[data-dice-status]')
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/shots/dice-${name}.png` })
const rolls = async () => ((await state()).tables.game_states[0] as { log: { outcome?: { naturals: number[]; total: number; success: boolean } }[] }).log.filter((e) => e.outcome)
/** Counts every throw the layer shows, also the ones that are over before the test looks. */
const count = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { throws: number }
  w.throws = 0
  let on = false
  new MutationObserver(() => {
    const now = document.querySelector('[data-dice-layer]')?.getAttribute('data-dice-layer') !== 'empty'
    if (now && !on) w.throws++
    on = now
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-dice-layer'], childList: true })
})
const throws = (page: Page) => page.evaluate(() => (window as unknown as { throws: number }).throws)
/** The next d20 of the app. */
const nextD20 = (page: Page, value: number) => page.evaluate((v) => { Math.random = () => (v - 0.5) / 20 }, value)
/** Ready for the first throw: the 3D part is fetched while the page is idle. */
const ready = (page: Page) => page.waitForTimeout(2500)
let n = 0
async function present(page: Page, campaign: string, cast: Partial<Throw>) {
  await page.addScriptTag({ type: 'module', content: "import { useDiceStore } from '/src/stores/diceStore.ts'; window.dice = useDiceStore" })
  await page.waitForFunction(() => 'dice' in window)
  return page.evaluate(([id, c]) => (window as unknown as { dice: { getState: () => { present: (id: string, casts: unknown[]) => boolean } } }).dice.getState().present(id, [c]), [campaign, { id: `test:${n++}`, title: ['Smyga', 'Stealth'], dice: [], bonus: [], total: null, success: null, crit: null, ...cast }] as const)
}
const d = (sides: number, value: number, counts = true) => ({ sides, value, counts })

test('D&D: one press is one roll, shown first and sent only when the player sends it', async ({ page }) => {
  await reset(bothGames())
  await page.goto(dndPlay)
  await turn(page, 'I sneak.', 'The guard yawns. Make a DC 15 Stealth check.')
  await ready(page)
  await count(page)
  await page.getByRole('button', { name: 'Tärningsslag' }).click()
  await expect(layer(page)).toHaveAttribute('data-dice-layer', 'empty')
  const before = await state()
  await nextD20(page, 13)
  const field = page.locator('#roll')
  await page.getByRole('button', { name: 'Slå T20' }).dblclick()
  await seen(page)
  await expect(field).toHaveValue('')
  await expect(page.getByRole('button', { name: 'Skicka slaget' })).toBeDisabled()
  await expect(spoken(page)).toHaveText('Stealth check · DC 15. Du slog 13.')
  await expect(field).toHaveValue('13')
  await shot(page, 'dnd-landed-1280')
  await gone(page)
  expect(await throws(page)).toBe(1)
  const after = await state()
  expect(after.modelCalls).toHaveLength(before.modelCalls.length)
  expect(after.writes).toHaveLength(before.writes.length)

  await reply('You slip past.')
  await page.getByRole('button', { name: 'Skicka slaget' }).click()
  await expect(page.getByText('You slip past.')).toBeVisible()
  expect((await state()).tables.messages.filter((m) => m.content === '🎲 13')).toHaveLength(1)
  expect(await throws(page)).toBe(1)
  // An own result above 20 is sent as it is, and never becomes a side of a die.
  await reply('Impressive.')
  if (!(await field.isVisible())) await page.getByRole('button', { name: 'Tärningsslag' }).click()
  await field.fill('24')
  await page.getByRole('button', { name: 'Skicka slaget' }).click()
  await expect(page.getByText('Impressive.')).toBeVisible()
  expect((await state()).tables.messages.some((m) => m.content === '🎲 24')).toBe(true)
  expect(await throws(page)).toBe(1)
  await page.reload()
  await expect(page.getByText('Impressive.')).toBeVisible()
  await page.waitForTimeout(600)
  await expect(layer(page)).toHaveAttribute('data-dice-layer', 'empty')
})

test('Last Standing: the saved roll is thrown once, and nothing tells it before the die', async ({ page }) => {
  await reset(bothGames())
  await page.goto(lsPlay)
  await turn(page, 'I listen.', 'You hold your breath.', check)
  await expect(layer(page)).toHaveAttribute('data-dice-layer', 'empty')
  await ready(page)
  await count(page)
  await reply('Steps above you.')
  await waiting(page).getByRole('button', { name: 'Slå', exact: true }).dblclick()
  await seen(page)
  // Until the dice have told it, the page keeps what it had.
  await expect(waiting(page)).toBeVisible()
  await expect(page.getByText('Steps above you.')).toHaveCount(0)
  await expect(spoken(page)).toContainText(/Instinkt.*(Lyckat|Misslyckat)/)
  const [roll] = await rolls()
  await expect(spoken(page)).toContainText(String(roll.outcome!.naturals[0]))
  await expect(spoken(page)).toContainText(String(roll.outcome!.total))
  await expect(spoken(page)).toContainText(roll.outcome!.success ? 'Lyckat' : 'Misslyckat')
  await expect(page.locator('body')).not.toContainText('SECRET')
  await shot(page, 'ls-landed-1280')
  await expect(page.getByText('Steps above you.')).toBeVisible()
  await gone(page)
  expect(await rolls()).toHaveLength(1)
  expect(await throws(page)).toBe(1)
  await page.reload()
  await expect(page.getByText('Steps above you.')).toBeVisible()
  await page.waitForTimeout(600)
  await expect(layer(page)).toHaveAttribute('data-dice-layer', 'empty')
})

test('a slow answer says so, and own dice are not thrown again', async ({ page }) => {
  await reset(bothGames())
  await page.goto(lsPlay)
  await turn(page, 'I listen.', 'Hush.', check)
  await page.route('**/roll', async (route) => { await new Promise((go) => setTimeout(go, 1200)); await route.fallback() })
  await reply('A door.')
  await waiting(page).getByRole('button', { name: 'Slå', exact: true }).click()
  await expect(page.getByText('Slaget avgörs…')).toBeVisible()
  await expect(layer(page)).toHaveAttribute('data-dice-layer', 'empty')
  await seen(page)
  await gone(page)
  await turn(page, 'I listen again.', 'Hush again.', check)
  await count(page)
  await waiting(page).getByRole('button', { name: 'Egna tärningar' }).click()
  await waiting(page).getByRole('spinbutton').fill('8')
  await reply('A cough.')
  await waiting(page).getByRole('button', { name: 'Använd mina tärningar' }).click()
  await expect(page.getByText('A cough.')).toBeVisible()
  expect(await throws(page)).toBe(0)
})

test('leaving for the other game in the middle of a throw takes nothing along', async ({ page }) => {
  await reset(bothGames())
  await page.goto(dndPlay)
  await turn(page, 'I sneak.', 'Make a Stealth check.')
  await ready(page)
  await page.getByRole('button', { name: 'Slå T20' }).click()
  await seen(page)
  await page.getByRole('button', { name: 'Byt spel' }).click()
  await page.getByRole('navigation', { name: 'Byt spel' }).getByRole('link', { name: 'Efter tystnaden' }).click()
  await expect(page).toHaveURL(new RegExp(LS))
  await expect(layer(page)).toHaveAttribute('data-dice-layer', 'empty')
  await expect(spoken(page)).toHaveText('')
  // The number is still in the draft of the first game.
  await page.goto(dndPlay)
  await expect(page.locator('#roll')).toHaveValue(/^\d+$/)
})

test('a press on the die or Escape goes to the result, and leaves writing and menus alone', async ({ page }) => {
  await reset(bothGames())
  await page.goto(dndPlay)
  await turn(page, 'I wait.', 'The rain falls.')
  await ready(page)
  await input(page).fill('Jag skriver')
  const long = { dice: [d(20, 13)], bonus: [{ label: ['Smidighet', 'Dexterity'] as [string, string], value: 4 }], total: 17, success: true }
  await present(page, DND, long)
  await seen(page)
  await page.keyboard.press('Escape')
  await expect(layer(page)).toHaveAttribute('data-dice-layer', 'roll')
  await expect(input(page)).toBeFocused()
  await page.locator('[data-die]').click({ force: true })
  await expect(page.locator('[data-dice-sum]')).toHaveText('13 + 4 = 17', { timeout: 200 })
  await expect(input(page)).toBeFocused()
  await expect(input(page)).toHaveValue('Jag skriver')
  await gone(page)
  await input(page).blur()
  await present(page, DND, long)
  await seen(page)
  await page.keyboard.press('Escape')
  await expect(spoken(page)).toHaveText('Smyga. Du slog 13. 13 + 4 = 17. Lyckat.', { timeout: 200 })
  await gone(page)
})

test('without movement, with it turned off, and fast', async ({ page }) => {
  await reset(bothGames())
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(dndPlay)
  await turn(page, 'I sneak.', 'Make a Stealth check.')
  await page.getByRole('button', { name: 'Slå T20' }).click()
  await expect(layer(page).locator('svg')).toBeVisible({ timeout: 300 })
  await expect(page.locator('#roll')).toHaveValue(/^\d+$/, { timeout: 300 })
  await shot(page, 'dnd-still-1280')
  await gone(page)

  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.getByRole('navigation', { name: 'Spelets områden' }).getByRole('button', { name: 'Inställningar' }).click()
  const setting = page.getByRole('combobox', { name: 'Tärningsanimationer' })
  await expect(setting).toHaveValue('normal')
  await setting.selectOption({ label: 'Av' })
  await page.getByRole('button', { name: 'Slå T20' }).click()
  await expect(layer(page).locator('svg')).toBeVisible({ timeout: 300 })
  await gone(page)
  await setting.selectOption({ label: 'Snabb' })
  await page.reload()
  await page.getByRole('navigation', { name: 'Spelets områden' }).getByRole('button', { name: 'Inställningar' }).click()
  await expect(setting).toHaveValue('fast')
  await shot(page, 'setting-1280')
  await ready(page)
  const took = await page.evaluate(async () => {
    const el = document.querySelector('[data-dice-layer]')!
    const until = async (empty: boolean) => { while ((el.getAttribute('data-dice-layer') === 'empty') !== empty) await new Promise(requestAnimationFrame) }
    ;[...document.querySelectorAll('button')].find((b) => b.textContent === 'Slå T20')!.click()
    await until(false)
    const from = performance.now()
    await until(true)
    return performance.now() - from
  })
  expect(took).toBeLessThan(1100)
})

test('a lost 3D surface in the middle of a throw shows the result lying still', async ({ page }) => {
  await reset(bothGames())
  await page.goto(lsPlay)
  await turn(page, 'I wait.', 'The rain falls.')
  await ready(page)
  await present(page, LS, { title: ['Instinkt', 'Instinct'], dice: [d(10, 8)], bonus: [{ label: ['Instinkt', 'Instinct'], value: 3 }], total: 11, success: true })
  await expect(layer(page)).toHaveAttribute('data-dice-layer', 'roll')
  await page.evaluate(() => document.querySelector<HTMLCanvasElement>('[data-dice-layer] canvas')!.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext())
  await expect(layer(page).locator('svg')).toBeVisible({ timeout: 500 })
  await expect(spoken(page)).toHaveText('Instinkt. Du slog 8. 8 + 3 = 11. Lyckat.')
  await gone(page)
  await present(page, LS, { dice: [d(12, 9)], total: 9 })
  await expect(layer(page).locator('svg')).toBeVisible()
  await gone(page)
})

const LOOKS: Record<string, Partial<Throw>> = {
  one: { dice: [d(20, 13)], bonus: [{ label: ['Smidighet', 'Dexterity'], value: 4 }], total: 17, success: true },
  pair: { dice: [d(20, 7, false), d(20, 18)], bonus: [{ label: ['Smidighet', 'Dexterity'], value: 3 }], total: 21, success: true },
  damage: { title: ['Skada', 'Damage'], dice: [d(8, 5), d(6, 3)], total: 8 },
  crit: { title: ['Anfall', 'Attack'], dice: [d(20, 20)], bonus: [{ label: ['Styrka', 'Strength'], value: 5 }], total: 25, success: true, crit: 'success' },
  many: { title: ['Skada', 'Damage'], dice: Array.from({ length: 12 }, (_, i) => d(6, (i % 6) + 1)), total: 42 },
}
for (const [game, campaign] of [['dnd', DND], ['ls', LS]] as const) for (const [width, height, touch] of [[1440, 900, false], [1024, 768, false], [768, 1024, false], [390, 844, true], [390, 430, true]] as const) {
  test(`${game} ${width}×${height}: readable, between the header and the field, and the story stays put`, async ({ page }) => {
    test.setTimeout(35_000)
    await page.setViewportSize({ width, height })
    await reset(bothGames())
    await page.goto(`/campaign/${campaign}/play`)
    await turn(page, 'I wait.', 'The rain falls over the roofs. '.repeat(30).trim())
    if (!touch && width > 1000) await page.getByRole('navigation', { name: 'Spelets områden' }).getByRole('button', { name: /Journal|Dagbok/ }).first().click()
    await ready(page)
    const story = page.getByText('The rain falls over the roofs.').last()
    const before = await story.boundingBox()
    for (const [name, cast] of Object.entries(LOOKS)) {
      await present(page, campaign, cast)
      await expect(layer(page)).toHaveAttribute('data-dice-layer', 'outcome', { timeout: 6000 })
      // All at once: the throw is on its way out.
      const { dice, words, field, counts } = await page.evaluate(() => {
        const boxes = (what: string) => [...document.querySelectorAll(what)].map((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom } })
        return { dice: boxes('[data-die]'), words: boxes('.dice-words'), field: boxes('#say')[0].top, counts: document.querySelector('[data-dice-layer]')!.textContent!.split('Räknas').length - 1 }
      })
      expect(dice.length).toBeGreaterThan(0)
      for (const box of [...dice, ...words]) {
        expect(box.left).toBeGreaterThanOrEqual(-1)
        expect(box.right).toBeLessThanOrEqual(width + 1)
        expect(box.top).toBeGreaterThanOrEqual(-1)
        expect(box.bottom).toBeLessThanOrEqual(field)
      }
      expect(counts).toBe(name === 'pair' ? 1 : 0)
      await shot(page, `${game}-${name}-${width}x${height}`)
      await gone(page)
    }
    expect(await story.boundingBox()).toEqual(before)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  })
}

test('D&D: a companion heals with open dice, and a short rest shows each hit die', async ({ page }) => {
  const seed = dagbok()
  seed.character_sheets = [{ id: uuid(700), campaign_id: DND, user_id: USER, data: { name: 'Mira', class: 'Ranger', level: 4, hp: { current: 9, max: 30, temp: 0 }, ac: 15, stats: { STR: 10, DEX: 14, CON: 14, INT: 10, WIS: 12, CHA: 10 }, hitDice: { current: 4, max: 4 }, race: 'Human', speed: 30, savingThrows: {}, skills: {}, spellSlots: {}, spells: [], feats: [], traits: [], proficiencies: [], equipment: [], currencies: { gp: 0, sp: 0, cp: 0, ep: 0, pp: 0 }, activeConditions: [] } }]
  await reset(seed)
  await page.goto(dndPlay)
  await step('profile', { source: 'Priest', maxHp: 27, hp: 27, ac: 13, abilities: { str: 16, dex: 10, con: 12, int: 13, wis: 16, cha: 13 }, skills: { Medicine: 7 }, zeroHp: 'saves', attacks: [], spells: [{ name: 'Healing Word', level: 1, time: 'bonus', feet: 60, heal: { dice: '2d4', more: '2d4', bonus: 3 } }], slots: { 1: 2 } })
  await turn(page, 'Följ med mig.', 'Svaret är ja.', { party: [{ npcId: D.hester, change: 'join', role: 'companion' }] })
  await page.waitForTimeout(1500)
  await step('plan', { round: false, acts: [{ who: D.hester, do: 'cast', spell: 'Healing Word', target: 'player', feet: 10, sees: true, speaks: true, slot: 1 }] })
  await reply('Värmen sprider sig.')
  await input(page).fill('Hjälp mig.')
  await input(page).press('Enter')
  await seen(page)
  await expect(page.getByText('Värmen sprider sig.')).toHaveCount(0)
  await expect(spoken(page)).toContainText(/\d \+ \d \+ 3 = \d+/)
  await expect(page.getByText('Värmen sprider sig.')).toBeVisible()
  await gone(page)

  await page.getByRole('navigation', { name: 'Spelets områden' }).getByRole('button', { name: 'Karaktär' }).click()
  await page.getByRole('button', { name: /vila/i }).first().click()
  await page.getByRole('slider').fill('2')
  await page.getByRole('button', { name: 'Kort vila', exact: true }).last().click()
  await seen(page)
  await expect(page.getByText(/^Healed/)).toHaveCount(0)
  await expect(spoken(page)).toContainText(/Kort vila\. Du slog \d+, \d+\. \d+ \+ \d+ \+ 4 = \d+\./)
  await expect(page.getByText(/^Healed/)).toBeVisible()
})

test('Last Standing: attack and damage are two throws', async ({ page }) => {
  await reset(bothGames())
  await page.goto(lsPlay)
  await turn(page, 'I enter.', 'A runner turns.', { encounter: { enemies: [{ type: 'runner', count: 1 }], awareness: 'detected', distance: 'near', initiator: 'player', cover: 1 } })
  await ready(page)
  await count(page)
  for (let i = 0; i < 6 && (await rolls()).length < 3; i++) {
    const roll = waiting(page).getByRole('button', { name: /^Slå/ }).first()
    const attack = page.getByRole('group', { name: 'Konfrontation' }).getByRole('button').filter({ hasText: /Skjut|Anfall|Attack/ }).first()
    await expect(roll.or(attack).first()).toBeEnabled({ timeout: 8000 })
    const before = (await rolls()).length
    await (await roll.isVisible() ? roll : attack).click()
    await page.waitForTimeout(300)
    if ((await rolls()).length > before) { await expect(spoken(page)).not.toHaveText(''); await gone(page) }
  }
  const saved = await rolls()
  expect(saved.length).toBeGreaterThan(0)
  expect(await throws(page)).toBeGreaterThanOrEqual(saved.length)
})
