import type { Page } from '@playwright/test'
import { delayReplies, expect, input, reply, reset, state, test, turn } from './setup'
import { bothGames, DND, LS, lsPlay } from './survivor'

const saved = async () => (await state()).tables.game_states[0] as { data: { health: number }; pending: { id: string } | null; log: { outcome?: { naturals: number[] } }[]; version: number }
const check = { check: { skill: 'instinct', difficulty: 'difficult', reason: 'SECRET-REASON' } }
const waiting = (page: Page) => page.getByRole('group', { name: 'Väntande slag' })
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/shots/${name}.png` })

test('a check: saved before the dice, kept over a reload, settled once and explained', async ({ page }) => {
  await reset(bothGames())
  await page.goto(lsPlay)
  await expect(page.getByRole('button', { name: 'Öppna överlevarens läge' })).toContainText('Hälsa 25/25')
  await expect(page.getByRole('button', { name: 'Slå T20' })).toHaveCount(0)
  await turn(page, 'I listen at the door.', 'You hold your breath.', check)
  await expect(waiting(page)).toBeVisible()
  await expect(page.locator('body')).not.toContainText(/SECRET|svårighet 9/)
  const id = (await saved()).pending!.id
  await page.reload()
  await expect(waiting(page)).toBeVisible()
  expect((await saved()).pending!.id).toBe(id)

  await waiting(page).getByRole('button', { name: 'Egna tärningar' }).click()
  await waiting(page).getByRole('spinbutton').fill('8')
  await reply('Steps, two floors up.')
  await waiting(page).getByRole('button', { name: 'Använd mina tärningar' }).click()
  await expect(page.getByText('Steps, two floors up.')).toBeVisible()
  await expect(waiting(page)).toHaveCount(0)
  const rolls = (await saved()).log.filter((e) => e.outcome)
  expect(rolls.map((e) => e.outcome!.naturals)).toEqual([[8]])
  const how = page.getByText('Så avgjordes det')
  await how.click()
  await expect(page.locator('details[open]').last()).toContainText(/s\.\s*\d+/)
})

test('the player can ask for a check and gets the roll card', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await reset(bothGames())
  await page.goto(lsPlay)
  await turn(page, 'I enter.', 'The hall is dark.')
  const dice = page.getByRole('button', { name: 'Begär ett slag', exact: true })
  await dice.click()
  const form = page.getByRole('form', { name: 'Begär ett slag' })
  await form.getByRole('combobox', { name: 'Färdighet' }).selectOption({ label: 'Medicin' })
  await form.getByRole('textbox').fill('undersöker såret')
  await shot(page, 'ls-ask-390')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  await reply('You fold the cloth back.', { check: { skill: 'medicine', difficulty: 'normal', reason: 'Reads the wound' } })
  await form.getByRole('button', { name: 'Begär slag' }).click()
  await expect(page.getByText('🎲 Medicin: undersöker såret')).toBeVisible()
  await expect(waiting(page)).toContainText('Medicin')
  await expect(form).toHaveCount(0)
  await expect(dice).toHaveCount(0)
})

test('own things are added under gear, and so is what the story picks up', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await reset(bothGames())
  await page.goto(lsPlay)
  await turn(page, 'I take the key.', 'The key is cold in your pocket.', { found: [{ item: 'Rostig nyckel' }] })
  await page.getByRole('navigation', { name: 'Spelets områden' }).getByRole('button', { name: 'Överlevare' }).click()
  await expect(page.getByRole('button', { name: 'Lämna: Rostig nyckel' })).toBeVisible()
  const form = page.getByRole('form', { name: 'Lägg till utrustning' })
  await form.getByLabel('Föremål').fill('Mors halsband')
  await form.scrollIntoViewIfNeeded()
  await shot(page, 'ls-add-390')
  await form.getByRole('button', { name: 'Lägg till' }).click()
  await expect(page.getByRole('button', { name: 'Lämna: Mors halsband' })).toBeVisible()
  await expect(form.getByLabel('Föremål')).toHaveValue('')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
})

test('a fight is fought with the rules of the book, one story per round', async ({ page }) => {
  await reset(bothGames())
  await page.goto(lsPlay)
  await turn(page, 'I enter.', 'A runner turns.', { encounter: { enemies: [{ type: 'runner', count: 1 }], awareness: 'detected', distance: 'near', initiator: 'player', cover: 1 } })
  for (let i = 0; i < 12; i++) {
    if (!(await saved()).pending) break
    await waiting(page).getByRole('button', { name: /^Slå/ }).click()
    await page.waitForTimeout(250)
  }
  await expect(page.locator('body')).not.toContainText(/initiativ T20|rustningsklass/i)
  await page.getByRole('navigation', { name: 'Spelets områden' }).getByRole('button', { name: /Strid|Konfrontation/ }).click()
  await expect(page.getByText(/Runner|Löpare/).first()).toBeVisible()
  await shot(page, 'ls-fight-desktop')
})

test('the narrator reads the attack aloud before the enemies answer', async ({ page }) => {
  const asked: { text: string; temperature?: number }[] = []
  await page.route('**/api/tts/stream', (route) => {
    asked.push(route.request().postDataJSON())
    return route.fulfill({ contentType: 'audio/mpeg', body: '' })
  })
  await page.addInitScript(() => localStorage.setItem('grimoire-speech', JSON.stringify({ state: { enabled: true, autoRead: true, ttsTemperature: 1.4 }, version: 0 })))
  await reset(bothGames())
  await page.goto(lsPlay)
  await turn(page, 'I enter.', 'A runner turns.', { encounter: { enemies: [{ type: 'runner', count: 1 }], awareness: 'detected', distance: 'near', initiator: 'player', cover: 1 } })
  const told = 'The attack is over in a heartbeat.'
  await reply(told)
  await page.getByRole('group', { name: 'Konfrontation' }).getByRole('button', { name: /^(Anfall|Närma dig)/ }).first().click()
  for (let i = 0; i < 8 && (await page.getByText(told).count()) === 0; i++) {
    const dice = waiting(page).getByRole('button', { name: /^Slå/ }).first()
    if (await dice.isVisible() && await dice.isEnabled()) await dice.click()
    await page.waitForTimeout(700)
  }
  await expect(page.getByText(told)).toBeVisible()
  await expect(page.getByText(/^Anfall Runner med/).last()).toBeVisible()
  await expect.poll(() => asked.map((a) => a.text)).toContain(told)
  expect(asked.every((a) => a.temperature === undefined)).toBe(true)
  await shot(page, 'ls-fight-told')
})

test('a broken answer keeps the roll, and trying again makes no new one', async ({ page }) => {
  await reset(bothGames())
  await page.goto(lsPlay)
  await turn(page, 'I listen.', 'Hush.', check)
  let cut = true
  await page.route('**/api/chat', (route) => (cut ? route.abort() : route.fallback()))
  await waiting(page).getByRole('button', { name: 'Slå', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Hämta svaret' })).toBeVisible()
  const before = await saved()
  expect(before.log.filter((e) => e.outcome)).toHaveLength(1)
  cut = false
  await reply('Steps above you.')
  await page.getByRole('button', { name: 'Hämta svaret' }).click()
  await expect(page.getByText('Steps above you.')).toBeVisible()
  const after = (await saved()).log.filter((e) => e.outcome)
  expect(after).toHaveLength(1)
  expect((await state()).tables.messages.filter((m) => m.role === 'user')).toHaveLength(2)
  expect(after[0].outcome).toEqual(before.log.filter((e) => e.outcome)[0].outcome)
})

test('a late answer never lands in the campaign opened meanwhile', async ({ page }) => {
  await reset(bothGames())
  await page.goto(lsPlay)
  await delayReplies(1500)
  await reply('The late answer from the station.')
  await input(page).fill('I wait.')
  await input(page).press('Enter')
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: 'Byt spel' }).click()
  await page.getByRole('navigation', { name: 'Byt spel' }).getByRole('link', { name: 'The Lantern Coast' }).click()
  await expect(page).toHaveURL(new RegExp(DND))
  await page.waitForTimeout(2200)
  await expect(page.locator('body')).not.toContainText('The late answer from the station.')
  const late = (await state()).tables.messages.filter((m) => m.content === 'The late answer from the station.')
  expect(late.every((m) => m.campaign_id === LS)).toBe(true)
})

test('a roll changed in another tab is not settled twice', async ({ page, context }) => {
  await reset(bothGames())
  await page.goto(lsPlay)
  await turn(page, 'I listen.', 'Hush.', check)
  const other = await context.newPage()
  await other.goto(lsPlay)
  await expect(waiting(other)).toBeVisible()
  await waiting(page).getByRole('button', { name: 'Slå', exact: true }).click()
  await expect(waiting(page)).toHaveCount(0)
  await waiting(other).getByRole('button', { name: 'Slå', exact: true }).click()
  await expect(other.getByRole('alert').first()).toBeVisible()
  expect((await saved()).log.filter((e) => e.outcome)).toHaveLength(1)
})

for (const [width, height] of [[390, 844], [885, 900], [1440, 900]] as const) {
  test(`${width} px: every survivor panel fits, with the field in reach`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await reset(bothGames())
    await page.goto('/dashboard?game=last-standing')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Efter tystnaden')
    await shot(page, `ls-start-${width}`)
    await page.goto(lsPlay)
    await turn(page, 'I listen.', 'Hush. The station holds its breath.', check)
    await expect(waiting(page)).toBeVisible()
    const box = (await input(page).boundingBox())!
    expect(box.y + box.height).toBeLessThanOrEqual(height)
    await shot(page, `ls-play-${width}`)
    const nav = page.getByRole('navigation', { name: 'Spelets områden' })
    for (const area of (await nav.getByRole('button').all()).slice(0, 2)) {
      await area.click()
      for (const tab of await page.getByRole('tab').all()) {
        await tab.click()
        const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
        expect(wide, (await tab.textContent()) ?? '').toBeLessThanOrEqual(0)
      }
      await page.getByRole('tab').first().click()
      await shot(page, `ls-panel-${width}-${await nav.getByRole('button').all().then((all) => all.length)}`)
      await page.keyboard.press('Escape')
    }
    await page.goto('/settings/ai')
    await expect(page.getByRole('radio', { name: /Balanserad/ })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    await shot(page, `ls-settings-${width}`)
  })
}
