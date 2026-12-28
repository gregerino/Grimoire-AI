import type { Page } from '@playwright/test'
import { expect, input, reset, state, test, turn, USER, uuid } from './setup'
import { bothGames, DND, LS, lsPlay } from './survivor'

const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme)
const dndPlay = `/campaign/${DND}/play`

test('the filter changes the page and its latest campaign, but nothing that is saved', async ({ page }) => {
  await reset(bothGames())
  await page.goto('/dashboard')
  const before = await state()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The Lantern Coast')
  expect(await theme(page)).toBe('neutral')
  await page.getByRole('button', { name: 'Last Standing', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Efter tystnaden')
  await expect(page.getByText('Vera · Smugglare')).toBeVisible()
  expect(await theme(page)).toBe('last-standing')
  await expect(page.getByRole('button', { name: 'Ny Last Standing-kampanj' })).toBeVisible()
  await expect(page.locator('main, body').first()).not.toContainText('The Lantern Coast')
  await page.reload()
  expect(await theme(page)).toBe('last-standing')
  await page.getByRole('button', { name: 'Dungeons & Dragons', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The Lantern Coast')
  expect(await theme(page)).toBe('dnd')
  const after = await state()
  expect(after.writes).toEqual(before.writes)
  expect(after.modelCalls).toEqual([])
})

test('an empty filter leads to the first survivor, who is made without D&D fields', async ({ page }) => {
  await reset({})
  await page.goto('/dashboard?game=last-standing')
  await expect(page.getByRole('heading', { name: 'Skapa din första överlevare' })).toBeVisible()
  await page.getByRole('button', { name: 'Ny Last Standing-kampanj' }).click()
  const dialog = page.getByRole('dialog', { name: 'Ny kampanj' })
  await expect(dialog.getByRole('radio', { name: /Last Standing/ })).toHaveAttribute('aria-checked', 'true')
  const next = dialog.getByRole('button', { name: 'Nästa' })
  await next.click()
  await expect(dialog.getByText('De är avstängda om du inte väljer dem.')).toBeVisible()
  await expect(dialog.getByRole('checkbox', { checked: true })).toHaveCount(0)
  await next.click()
  await expect(dialog.getByRole('heading', { name: 'Din överlevare' })).toBeVisible()
  await expect(dialog).not.toContainText(/Beyond|Nivå \d|Dungeon/)
  await expect(next).toBeDisabled()
  await dialog.getByLabel('Överlevarens namn').fill('Vera')
  for (const group of await dialog.getByRole('group').all()) {
    const radios = group.getByRole('radio')
    if (await radios.count() && !(await group.getByRole('radio', { checked: true }).count())) await radios.first().check()
  }
  await expect(next).toBeEnabled()
  await next.click()
  await dialog.getByLabel('Kampanjens namn').fill('Efter tystnaden')
  await dialog.getByRole('button', { name: 'Skapa och börja spela' }).click()
  await expect(page).toHaveURL(/\/campaign\/.+\/play$/)
  await expect(input(page)).toBeEnabled()
  expect(await theme(page)).toBe('last-standing')
  const { tables, modelCalls } = await state()
  expect(tables.campaigns).toHaveLength(1)
  expect(tables.campaigns[0]).toMatchObject({ user_id: USER, name: 'Efter tystnaden', character_name: 'Vera', system_id: 'last-standing', ruleset_version: 'core-1' })
  expect(tables.game_states).toHaveLength(1)
  expect(modelCalls).toEqual([])
})

test('switching game while creating warns only when something would be lost', async ({ page }) => {
  await reset({})
  await page.goto('/dashboard?game=last-standing')
  await page.getByRole('button', { name: 'Ny Last Standing-kampanj' }).click()
  const dialog = page.getByRole('dialog', { name: 'Ny kampanj' })
  const dnd = dialog.getByRole('radio', { name: /Dungeons/ })
  await dnd.click()
  await expect(dnd).toHaveAttribute('aria-checked', 'true')
  await dialog.getByRole('radio', { name: /Last Standing/ }).click()
  await dialog.getByRole('button', { name: 'Nästa' }).click()
  await dialog.getByRole('checkbox').first().check()
  await dialog.getByRole('button', { name: 'Tillbaka' }).click()
  await dnd.click()
  await expect(dialog.getByRole('alertdialog')).toContainText('försvinner om du byter')
  await dialog.getByRole('button', { name: 'Behåll' }).click()
  await expect(dnd).toHaveAttribute('aria-checked', 'false')
  await dnd.click()
  await dialog.getByRole('button', { name: 'Byt ändå' }).click()
  await expect(dnd).toHaveAttribute('aria-checked', 'true')
})

test('two games in two tabs keep their own story, theme and draft', async ({ page, context }) => {
  await reset(bothGames())
  await page.goto(dndPlay)
  await expect(input(page)).toBeEnabled()
  const other = await context.newPage()
  await other.goto(lsPlay)
  await expect(input(other)).toBeEnabled()
  expect([await theme(page), await theme(other)]).toEqual(['dnd', 'last-standing'])
  await input(page).fill('A draft for the coast')
  await turn(other, 'I listen.', 'Nothing moves in the station.')
  await expect(page.locator('body')).not.toContainText('Nothing moves in the station.')
  await expect(input(page)).toHaveValue('A draft for the coast')
  await turn(page, 'I sail.', 'The harbour falls behind.')
  await expect(other.locator('body')).not.toContainText('The harbour falls behind.')
  const { tables, modelCalls } = await state()
  expect(tables.messages.find((m) => m.content === 'Nothing moves in the station.')!.campaign_id).toBe(LS)
  expect(tables.messages.find((m) => m.content === 'The harbour falls behind.')!.campaign_id).toBe(DND)
  const [ls, dnd] = [modelCalls.find((c) => c.system.includes('I listen.'))!, modelCalls.find((c) => c.system.includes('I sail.'))!]
  expect(ls.system).not.toMatch(/Dungeon Master|Lantern Coast|Mira/)
  expect(dnd.system).not.toMatch(/Last Standing|Vera/)
})

test('the menu in play leads to the other game, and back restores the draft', async ({ page }) => {
  await reset(bothGames())
  await page.goto(dndPlay)
  await input(page).fill('Half a thought')
  await page.getByRole('button', { name: 'Byt spel' }).click()
  const menu = page.getByRole('navigation', { name: 'Byt spel' })
  await expect(menu.getByRole('link', { name: 'Alla kampanjer' })).toBeVisible()
  await menu.getByRole('link', { name: 'Efter tystnaden' }).click()
  await expect(page).toHaveURL(new RegExp(LS))
  await expect.poll(() => theme(page)).toBe('last-standing')
  await expect(input(page)).toHaveValue('')
  await page.goBack()
  await expect.poll(() => theme(page)).toBe('dnd')
  await expect(input(page)).toHaveValue('Half a thought')
})

test('a campaign from an unknown game is explained, never opened as D&D', async ({ page }) => {
  const seed = bothGames()
  seed.campaigns[1].system_id = 'space-opera'
  await reset(seed)
  for (const path of [lsPlay, `/campaign/${LS}`]) {
    await page.goto(path)
    await expect(page.getByRole('alert')).toContainText('finns i den här versionen')
    await expect(input(page)).toHaveCount(0)
  }
  expect((await state()).modelCalls).toEqual([])
})

test('AI levels are saved, and usage is shown without calling a model', async ({ page }) => {
  const seed = bothGames()
  const row = { user_id: USER, provider: 'openai', model: 'gpt-6.3-astra', task: 'story', status: 'ok', system_id: 'last-standing', campaign_id: LS, latency_ms: 10 }
  seed.ai_usage = [
    { id: uuid(400), ...row, input_tokens: 1200, cached_tokens: 800, output_tokens: 90, reasoning_tokens: 40 },
    { id: uuid(401), ...row, input_tokens: null, output_tokens: null },
  ]
  await reset(seed)
  await page.goto('/settings/ai')
  await expect(page.getByRole('radio', { name: /Balanserad/ })).toBeChecked()
  await page.getByRole('radio', { name: /Sparsam/ }).check()
  await expect.poll(async () => (await state()).tables.ai_settings?.[0]?.level).toBe('sparse')
  await page.reload()
  await expect(page.getByRole('radio', { name: /Sparsam/ })).toBeChecked()
  const table = page.getByRole('table')
  await expect(table).toContainText('1 utan siffror')
  await expect(table).toContainText('Berättelsen, Last Standing')
  await expect(table).toContainText(/1\s200/)
  expect((await state()).modelCalls).toEqual([])
})
