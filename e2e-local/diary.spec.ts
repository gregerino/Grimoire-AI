import { daysAgo, expect, reset, sevenSessions, state, test, uuid } from './setup'

const C = uuid(1)
const chapter = (n: number) => `/campaign/${C}/play?chapter=${uuid(10 + n)}`

test('selected words in the diary become a goal only when the player saves it', async ({ page }) => {
  await reset(sevenSessions())
  await page.goto(chapter(7))
  await page.getByText('asked for help, and I promised to find her brother.').click({ clickCount: 3 })
  await page.getByRole('button', { name: 'Gör markerad text till ett personligt mål' }).click()
  const field = page.getByRole('textbox', { name: 'Mål', exact: true })
  await expect(field).toHaveValue(/I promised to find her brother/)
  expect((await state()).writes).toEqual([])
  await field.fill('Find the brother')
  await page.getByRole('button', { name: 'Spara', exact: true }).click()
  await expect(page.getByText('Find the brother')).toBeVisible()
  expect((await state()).tables.quests).toEqual([expect.objectContaining({ title: 'Find the brother', priority: 'personal', status: 'active' })])
})

test('decisions, finds and new places stand beside the chapter and lead to the right one', async ({ page }) => {
  const seed = sevenSessions()
  seed.story_threads = [
    { id: uuid(100), campaign_id: C, session_id: uuid(13), kind: 'promise', summary: 'You promised to return.', status: 'resolved', outcome: 'You returned in time.', resolved_session_id: uuid(16), dm_secret: 'SECRET' },
    { id: uuid(101), campaign_id: C, session_id: uuid(13), kind: 'world', summary: 'SECRET event', known_to_player: false },
  ]
  seed.inventory_items = [{ id: uuid(90), campaign_id: C, name: 'Sealed letter', category: 'scroll', description: 'Come alone.', created_at: daysAgo(15, 1) }]
  seed.world_locations.push({ id: uuid(52), campaign_id: C, name: 'Gull Rock', status: 'known', discovered: true, created_at: daysAgo(15, 1) })
  await reset(seed)
  await page.goto(chapter(3))
  const main = page.getByRole('main')
  await expect(main).toContainText('You promised to return.')
  await expect(main).toContainText('Sealed letter')
  await expect(main).toContainText('Come alone.')
  await expect(main.getByRole('button', { name: 'Gull Rock' })).toBeVisible()
  await expect(page.locator('body')).not.toContainText('SECRET')
  await main.getByRole('button', { name: 'Läs kapitlet' }).click()
  await expect(page.getByRole('heading', { name: 'Chapter title 6' })).toBeVisible()
  await expect(main).toContainText('You returned in time.')
  await main.getByRole('button', { name: 'Där det började' }).click()
  await expect(page.getByRole('heading', { name: 'Chapter title 3' })).toBeVisible()
})

test('focus returns to the same name after looking someone up', async ({ page }) => {
  await reset(sevenSessions())
  await page.goto(chapter(7))
  const place = page.getByRole('main').getByRole('button', { name: 'Old Mill' })
  await place.click()
  await page.getByRole('complementary', { name: 'Världen' }).getByRole('button', { name: 'Stäng', exact: true }).click()
  await expect(place).toBeFocused()
})

test('two entries are joined only by the player, keep their memories and can be separated', async ({ page }) => {
  const seed = sevenSessions()
  seed.npcs.push({ id: uuid(62), campaign_id: C, name: 'Alma', disposition: 'neutral' })
  seed.npc_interaction_logs.push({ id: uuid(72), campaign_id: C, npc_id: uuid(62), session_id: null, interaction_type: 'conversation', summary: 'She sold you bread.', sentiment: null, created_at: daysAgo(1) })
  await reset(seed)
  await page.goto(`/campaign/${C}`)
  await page.getByRole('tab', { name: 'Personer' }).click()
  await page.getByRole('button', { name: 'Samma person' }).click()
  await expect(page.getByRole('region', { name: 'Vem är vem?' })).toHaveCount(0)
  await page.getByRole('button', { name: /Alma Rosenthal/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Alma Rosenthal' })
  await expect(dialog).toContainText('She sold you bread.')
  await expect(dialog).toContainText('You promised Alma to find her brother.')
  expect((await state()).tables.npcs).toHaveLength(2)
  await dialog.getByRole('button', { name: 'Dela upp igen' }).click()
  await expect(dialog).not.toContainText('She sold you bread.')
  await expect.poll(async () => (await state()).tables.npcs.every((n) => n.merged_into === null)).toBe(true)
  // The answer is remembered: the question does not come back.
  await page.keyboard.press('Escape')
  await expect(page.getByRole('region', { name: 'Vem är vem?' })).toHaveCount(0)
})
