// The player's journal from the outside. The names are test data.
import type { Page } from '@playwright/test'
import { breakTables, daysAgo, expect, input, removeRow, reset, sevenSessions, state, test, turn, USER, uuid, type Tables } from './setup'
import { area, heading, inside, quick, searchField, unfold } from './panel'
import { bothGames, LS, lsPlay } from './survivor'

const C = uuid(1)
const play = `/campaign/${C}/play`
const TOBLEN = uuid(61)
const QUEST = uuid(91)
const REPLY = 'Toblen leans closer. "The Redbrands meet at the Sleeping Giant," he says.'
const entry = (n: number, over: object) => ({
  id: uuid(200 + n), campaign_id: C, user_id: USER, kind: 'note', certainty: null, quote: null, comment: '', speaker_npc_id: null, source_kind: null, session_id: null, message_id: null,
  quote_start: null, location_id: null, world_day: null, world_hour: null, npc_ids: [], location_ids: [], quest_ids: [], conflict_ids: [], pinned: false, visibility: 'private', created_at: daysAgo(1), updated_at: daysAgo(1), ...over,
})

/** A break after ten things on one date in the same quest. */
function greywater(): Tables {
  const seed = sevenSessions(C, { world_day: 1, world_hour: 9 })
  seed.world_locations[0].name = 'Greywater Chapel'
  seed.npcs = [
    { id: uuid(60), campaign_id: C, name: 'Hester Vale', disposition: 'friendly', location_id: uuid(50), is_alive: true },
    { id: TOBLEN, campaign_id: C, name: 'Toblen Stonehill', disposition: 'friendly', occupation: 'Innkeeper' },
  ]
  seed.npc_interaction_logs = []
  const at = daysAgo(2)
  seed.quests = [{
    id: QUEST, campaign_id: C, title: 'The Missing Eight', status: 'active', priority: 'main', description: 'Eight people are gone.', source_npc_id: uuid(60), target_location_id: null, created_at: daysAgo(9),
    updates: Array.from({ length: 10 }, (_, i) => ({ timestamp: at, text: i === 9 ? 'Alden told you about the hidden stair.' : `Event number ${i + 1}.` })),
  }]
  seed.journal_state = [{ campaign_id: C, user_id: USER, followed_kind: 'quest', followed_id: QUEST, followed_recipe: null, seen_at: null }]
  seed.journal_entries = [entry(1, { kind: 'clue', comment: 'The altar stone has been moved.', quest_ids: [QUEST] })]
  return seed
}
const follow = async (page: Page) => {
  await area(page, /^(Dagbok|Journal)/).click()
  await unfold(page, 'Uppdrag och mål')
}
/** Marks a piece of the text the way a mouse would. */
const mark = (page: Page, words: string) => page.evaluate((wanted) => {
  for (const root of document.querySelectorAll('[data-quotable]')) {
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const i = node.textContent!.indexOf(wanted)
      if (i < 0) continue
      const range = document.createRange()
      range.setStart(node, i)
      range.setEnd(node, i + wanted.length)
      getSelection()!.removeAllRanges()
      getSelection()!.addRange(range)
      return
    }
  }
  throw new Error(`not on the page: ${wanted}`)
}, words)
const scrollTop = (page: Page) => page.evaluate(() => document.querySelector('main [data-scroller]:not(article *)')!.scrollTop)

for (const [width, height] of [[390, 844], [768, 1024], [1440, 900]] as const) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height }, hasTouch: width < 1000 })

    test('1. after a break: place, company, quest, latest and its history in order', async ({ page }) => {
      await reset(greywater())
      await page.goto(play)
      await area(page, /^Dagbok/).click()
      await unfold(page, 'Just nu')
      const panel = inside(page)
      await expect(panel).toContainText('Greywater Chapel')
      await expect(panel).toContainText('Du är här med Hester Vale.')
      await expect(panel).toContainText('Du följer')
      await expect(panel).toContainText('Alden told you about the hidden stair.')
      await expect(panel).toContainText('The altar stone has been moved.')
      await expect(panel).toContainText('Do you follow the tracks north?')
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
      await page.screenshot({ path: `test-results/shots/now-${width}.png` })
      await panel.getByRole('button', { name: 'Visa uppdrag' }).click()
      await page.getByRole('button', { name: 'Visa historik (10)' }).click()
      const items = await page.getByRole('list', { name: 'Historik' }).locator('ul li').allTextContents()
      expect(items).toEqual([...Array.from({ length: 9 }, (_, i) => `Event number ${i + 1}.`), 'Alden told you about the hidden stair.'])
      await page.screenshot({ path: `test-results/shots/quest-${width}.png` })
      expect((await state()).modelCalls).toEqual([])
    })

    test('2. a clue in the middle of a scene leaves the draft, the cursor and the place in the text', async ({ page }) => {
      await reset(greywater())
      await page.goto(play)
      await turn(page, 'I ask Toblen.', REPLY, undefined, `\n\n${'The rain keeps falling on the roof of the inn.\n\n'.repeat(40)}`)
      const before = (await state()).tables.messages.length
      await input(page).fill('I walk to the door and')
      await input(page).evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(7, 7))
      await page.evaluate(() => { document.querySelector('main [data-scroller]')!.scrollTop = 600 })
      await page.waitForTimeout(400)
      const top = await scrollTop(page)
      await mark(page, 'The rain keeps falling')
      await page.getByRole('toolbar', { name: 'Markerad text' }).getByRole('button', { name: 'Spara ledtråd' }).click()
      await expect(page.getByText('Sparad')).toBeVisible()
      await area(page, /^Världen/).click()
      await unfold(page, 'Personer')
      await page.getByRole('button', { name: 'Stäng', exact: true }).first().click()
      await expect(input(page)).toHaveValue('I walk to the door and')
      expect(await input(page).evaluate((el: HTMLTextAreaElement) => el.selectionStart)).toBe(7)
      expect(Math.abs(await scrollTop(page) - top)).toBeLessThan(60)
      await area(page, /^Världen/).click()
      await expect(inside(page).getByRole('button', { name: /^Personer/ })).toHaveAttribute('aria-expanded', 'true')
      const { tables } = await state()
      expect(tables.messages).toHaveLength(before)
      expect(tables.journal_entries.filter((e) => e.quote)).toEqual([expect.objectContaining({ kind: 'clue', quote: 'The rain keeps falling', visibility: 'private', source_kind: 'message', location_id: uuid(50) })])
    })
  })
}

test('3. searching for Redbrands leads to the words and back, also when the source is changed or gone', async ({ page }) => {
  const seed = greywater()
  seed.quests.push({ id: uuid(92), campaign_id: C, title: 'Stop the Redbrands', status: 'active', priority: 'side', updates: [] })
  seed.messages.push({ id: uuid(88), campaign_id: C, session_id: uuid(12), role: 'assistant', content: REPLY, created_at: daysAgo(18, 1.5) })
  seed.messages.push({ id: uuid(89), campaign_id: C, session_id: uuid(12), role: 'assistant', content: 'A different text now.', created_at: daysAgo(18, 1.6) })
  const from = { source_kind: 'message', session_id: uuid(12) }
  seed.journal_entries.push(
    entry(2, { comment: 'Redbrands wear red cloaks' }),
    entry(3, { ...from, comment: 'Edited one', message_id: uuid(89), quote: 'The old words' }),
    entry(4, { ...from, comment: 'Lost one', message_id: null, quote: 'Gone words' }),
  )
  await reset(seed)
  await page.goto(play)
  await input(page).fill('half a thought')
  await page.keyboard.press('ControlOrMeta+k')
  const search = page.getByRole('listbox', { name: 'Träffar' })
  await searchField(page).fill('Redbrands')
  await expect(search.getByRole('option')).toHaveCount(3)
  await expect(search).toContainText('Stop the Redbrands')
  await expect(search).toContainText('Redbrands wear red cloaks')
  await page.screenshot({ path: 'test-results/shots/search-1440.png' })
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(search.getByRole('option', { selected: true })).toContainText('Toblen leans closer')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Källan är markerad.')).toBeVisible()
  expect(await page.evaluate(() => [...CSS.highlights.get('journal-source')!].map(String))).toEqual(['Redbrands'])
  await expect(page.getByRole('main').getByText('meet at the Sleeping Giant')).toBeInViewport()
  await page.getByRole('button', { name: 'Tillbaka till scenen' }).click()
  await expect(input(page)).toHaveValue('half a thought')
  await expect(input(page)).toBeFocused()

  // The search is still there, as it was left.
  await expect(searchField(page)).toHaveValue('Redbrands')
  await page.getByRole('button', { name: 'Rensa sökningen' }).click()
  await page.getByRole('button', { name: /^Edited one/ }).click()
  await page.getByRole('button', { name: /^Lost one/ }).click()
  await page.getByRole('article').filter({ hasText: 'Edited one' }).getByRole('button', { name: 'Visa samtalet' }).click()
  await expect(page.getByText(/Texten har ändrats/)).toBeVisible()
  const lost = page.getByRole('article').filter({ hasText: 'Lost one' })
  await expect(lost).toContainText('finns inte längre')
  await expect(lost).toContainText('Gone words')
  await expect(lost.getByRole('button', { name: 'Visa samtalet' })).toHaveCount(0)
  // Deleted while the note still points at it.
  await page.getByRole('button', { name: 'Tillbaka till scenen' }).click()
  await page.reload()
  await removeRow('messages', uuid(89))
  await page.getByRole('navigation', { name: 'Spelets områden' }).getByRole('button', { name: /^Dagbok/ }).click()
  await page.getByRole('button', { name: /^Edited one/ }).click()
  await page.getByRole('article').filter({ hasText: 'Edited one' }).getByRole('button', { name: 'Visa samtalet' }).click()
  await expect(page.getByText(/Källan finns inte kvar/)).toBeVisible()
})

test('4. a theory reaches the model only while it is shared', async ({ page }) => {
  await reset(greywater())
  await page.goto(play)
  await page.getByRole('button', { name: 'Anteckna', exact: true }).click()
  const note = quick(page)
  await note.getByRole('textbox', { name: 'Anteckning' }).fill('Hester is VIOLETMOTH in disguise')
  await note.getByRole('button', { name: 'Fler val' }).click()
  await note.getByLabel(/^Sort/).selectOption({ label: 'Teori' })
  await note.getByRole('button', { name: 'Spara', exact: true }).click()
  await expect(note.getByRole('textbox', { name: 'Anteckning' })).toHaveValue('')
  await page.getByRole('button', { name: 'Stäng', exact: true }).first().click()
  const told = async () => JSON.stringify((await state()).modelCalls.at(-1)).includes('VIOLETMOTH')
  await turn(page, 'I look around.', 'Nothing moves.')
  expect(JSON.stringify((await state()).modelCalls)).not.toContain('VIOLETMOTH')

  const set = async (label: string) => {
    await area(page, /^Dagbok/).click()
    await page.getByRole('article').filter({ hasText: 'VIOLETMOTH' }).getByRole('button', { name: /^Ändra/ }).click()
    const edit = inside(page).getByRole('region', { name: 'Ändra anteckning' })
    await edit.getByRole('button', { name: /^Vem får läsa/ }).click()
    await edit.locator('label', { hasText: label }).click()
    await edit.getByRole('button', { name: 'Spara', exact: true }).click()
    await expect(edit).toHaveCount(0)
    await page.getByRole('button', { name: 'Stäng', exact: true }).first().click()
  }
  await set('Delad med spelledaren')
  await turn(page, 'I wait.', 'The wind turns.')
  expect(await told()).toBe(true)
  await set('Bara jag')
  await turn(page, 'I sit down.', 'The bench creaks.')
  expect(await told()).toBe(false)
})

test('5. an older survivor keeps both texts, each with its origin', async ({ page }) => {
  const seed = bothGames()
  const journal = (seed.game_states[0].data as { journal: Record<string, string> }).journal
  Object.assign(journal, { objectives: 'Reach Boston', notes: 'Trust nobody', kills: 'Two runners' })
  seed.campaigns[1].player_notes = '<p>The free page</p>'
  seed.quests = [{ id: uuid(95), campaign_id: LS, title: 'Find Ellen', status: 'active', priority: 'personal', updates: [] }]
  await reset(seed)
  await page.goto(lsPlay)
  await area(page, /^Journal/).click()
  await unfold(page, 'Uppdrag och mål')
  const panel = inside(page)
  for (const text of ['Reach Boston', 'Trust nobody', 'Find Ellen']) await expect(panel).toContainText(text)
  await panel.getByRole('button', { name: 'Gör till anteckning' }).click()
  await quick(page).getByRole('button', { name: 'Spara', exact: true }).click()
  await expect(page.getByRole('article').filter({ hasText: 'Trust nobody' })).toBeVisible()
  await panel.getByRole('button', { name: /Fri sida/ }).click()
  await expect(panel).toContainText('The free page')
  await page.keyboard.press('Escape')
  await unfold(page, 'Reselogg')
  await expect(page.getByRole('textbox', { name: 'Dödade' })).toHaveValue('Two runners')
  const { tables } = await state()
  expect((tables.game_states[0].data as { journal: object }).journal).toMatchObject({ objectives: 'Reach Boston', notes: 'Trust nobody', kills: 'Two runners' })
  expect(tables.campaigns[1].player_notes).toBe('<p>The free page</p>')
  expect(tables.journal_entries).toHaveLength(1)
})

test('6. status opens the right part, and a followed recipe says what is missing', async ({ page }) => {
  const seed = bothGames()
  await reset(seed)
  await page.goto(lsPlay)
  const gear = page.getByRole('button', { name: /^Öppna utrustningen/ })
  await expect(page.getByRole('button', { name: /^Öppna överlevarens läge/ })).toContainText('Hälsa 25/25')
  await gear.click()
  await expect(page.getByRole('heading', { name: 'Vapen' })).toBeInViewport()
  await page.getByRole('tab', { name: 'Arbetsbänk' }).click()
  await page.getByRole('button', { name: /^Följ recept/ }).first().click()
  await area(page, /^Journal/).click()
  await unfold(page, 'Just nu')
  await expect(inside(page)).toContainText('Saknas')
  // Found, not used up.
  const { tables } = await state()
  const data = tables.game_states[0].data as { ammo: Record<string, number>; materials: Record<string, number> }
  for (const k of Object.keys(data.materials)) data.materials[k] = 5
  data.ammo.arrow = 5
  await reset(tables)
  await page.reload()
  await area(page, /^Journal/).click()
  await unfold(page, 'Just nu')
  await expect(inside(page)).toContainText('Du har allt som behövs.')
  expect((await state()).tables.game_states[0].data).toMatchObject({ materials: data.materials })
  await page.screenshot({ path: 'test-results/shots/ls-now.png' })
})

test('7. two entries for one person are compared, joined and separated, with their links', async ({ page }) => {
  const seed = greywater()
  seed.npcs.push({ id: uuid(63), campaign_id: C, name: 'Sildar Hallwinter', disposition: 'friendly', occupation: 'Knight' }, { id: uuid(64), campaign_id: C, name: 'Sildar', disposition: 'neutral', description: 'A man in a cage.' })
  seed.journal_entries.push(entry(5, { comment: 'He owes me', npc_ids: [uuid(64)] }))
  await reset(seed)
  await page.goto(play)
  await area(page, /^Världen/).click()
  await unfold(page, 'Personer')
  const ask = page.getByRole('region', { name: 'Vem är vem?' })
  await expect(ask).toContainText('Knight')
  await expect(ask).toContainText('A man in a cage.')
  await ask.getByRole('button', { name: 'Slå ihop' }).click()
  await expect(ask).toHaveCount(0)
  await page.getByRole('tabpanel').getByRole('button', { name: /Sildar Hallwinter/ }).click()
  await expect(heading(page, 'Sildar Hallwinter')).toBeVisible()
  const card = inside(page).getByRole('article', { name: 'Sildar Hallwinter' })
  await expect(card).toContainText('He owes me')
  await card.getByRole('button', { name: 'Dela upp igen' }).click()
  await expect(card).not.toContainText('He owes me')
  expect((await state()).tables.journal_entries.find((e) => e.id === uuid(205))!.npc_ids).toEqual([uuid(64)])
})

test('8. a note that could not be saved stays, and a new try gives one note', async ({ page }) => {
  await reset(greywater())
  await page.goto(play)
  await page.getByRole('button', { name: 'Anteckna', exact: true }).click()
  const note = quick(page)
  const text = note.getByRole('textbox', { name: 'Anteckning' })
  await text.fill('First line')
  await text.press('Shift+Enter')
  await text.pressSequentially('second')
  await breakTables('journal_entries')
  await note.getByRole('button', { name: 'Spara', exact: true }).click()
  await expect(note).toContainText('Kunde inte spara. Texten och kopplingarna finns kvar.')
  await page.keyboard.press('Escape')
  await page.reload()
  await breakTables()
  await page.getByRole('button', { name: 'Anteckna', exact: true }).click()
  await expect(text).toHaveValue('First line\nsecond')
  await note.getByRole('button', { name: 'Spara', exact: true }).dblclick()
  await expect(text).toHaveValue('')
  const { tables } = await state()
  expect(tables.journal_entries.filter((e) => e.comment === 'First line\nsecond')).toHaveLength(1)
  expect(tables.messages).toHaveLength(7)
})

test('8. a new campaign shows nothing it does not know, and takes a first note', async ({ page }) => {
  const seed = sevenSessions()
  await reset({ campaigns: [{ ...seed.campaigns[0], current_location_id: null, world_day: 1, world_hour: 8 }] })
  await page.goto(play)
  await area(page, /^Dagbok/).click()
  await unfold(page, 'Just nu')
  const panel = inside(page).getByRole('region', { name: 'Just nu' })
  await expect(panel).toContainText('Berättelsen har inte börjat')
  for (const part of ['Senast', 'Ledtråd', 'Öppen fråga', 'Dag 1', 'Du följer']) await expect(panel).not.toContainText(part)
  await quick(page).getByRole('textbox').fill('Bring a rope')
  await page.getByRole('button', { name: 'Spara', exact: true }).click()
  await expect(page.getByText('Sparad')).toBeVisible()
  const { tables, modelCalls } = await state()
  expect(tables.journal_entries).toHaveLength(1)
  expect([tables.sessions ?? [], tables.messages ?? [], modelCalls]).toEqual([[], [], []])
})

test('changes stand under their reply, are counted, and are read when seen', async ({ page }) => {
  await reset(greywater())
  await page.goto(play)
  await turn(page, 'I look.', 'You find things.', { lootFound: ['Key', 'Rope', 'Map', 'Lamp'].map((name) => ({ name, category: 'gear', rarity: 'common', description: 'Found.' })) })
  const list = page.locator('details').filter({ hasText: 'Det här ändrades (4)' })
  await expect(list.getByRole('listitem')).toHaveCount(3)
  await list.getByRole('button', { name: 'Visa alla (4)' }).click()
  await expect(list.getByRole('listitem')).toHaveCount(4)
  const loot = page.getByRole('button', { name: 'Stäng', exact: true })
  if (await loot.count()) await loot.first().click()
  const diary = area(page, /^Dagbok/)
  await expect(diary).toContainText('4')
  await diary.click()
  // Counted until they are on screen.
  await expect(diary).toContainText('4')
  await unfold(page, 'Just nu')
  await expect(page.getByRole('region', { name: 'Sedan sist' })).toContainText('Föremål tillagt · Key')
  await expect(diary).not.toContainText('4')
  await page.reload()
  await expect(page.getByText('Det här ändrades (4)')).toHaveCount(1)
  await expect(diary).not.toContainText('4')
})

test('9. the two games keep their own tabs, words and drafts', async ({ page }) => {
  const seed = greywater()
  const both = bothGames()
  seed.campaigns.push(both.campaigns[1])
  seed.game_states = both.game_states
  await reset(seed)
  await page.goto(play)
  await input(page).fill('Dragon draft')
  await follow(page)
  await page.goto(lsPlay)
  await expect(input(page)).toHaveValue('')
  await input(page).fill('Survivor draft')
  await area(page, /^Journal/).click()
  const quests = inside(page).getByRole('button', { name: /^Uppdrag och mål/ })
  await expect(quests).toHaveAttribute('aria-expanded', 'false')
  await expect(inside(page).getByRole('button', { name: /^Reselogg/ })).toBeVisible()
  await page.goto(play)
  await expect(input(page)).toHaveValue('Dragon draft')
  await area(page, /^Dagbok/).click()
  await expect(quests).toHaveAttribute('aria-expanded', 'true')
  // Kept per user.
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('grimoire-local:')).every((k) => k.includes('00000000-0000-4000-8000-000000000001')))).toBe(true)
})

test('10. reading, searching, noting and following ask no model', async ({ page }) => {
  await reset(greywater())
  await page.goto(play)
  await follow(page)
  await page.getByRole('tabpanel').getByRole('button', { name: /The Missing Eight/ }).click()
  await page.getByRole('button', { name: /^Sluta följa/ }).click()
  await page.getByRole('button', { name: /^Följ:/ }).click()
  await expect.poll(async () => (await state()).tables.journal_state[0]).toMatchObject({ followed_kind: 'quest', followed_id: QUEST })
  await page.getByRole('button', { name: 'Sök i kampanjen' }).click()
  await expect(searchField(page)).toBeFocused()
  await searchField(page).fill('altar')
  await page.getByRole('listbox', { name: 'Träffar' }).getByRole('option').first().click()
  await inside(page).getByRole('button', { name: /^Ändra/ }).click()
  await expect(inside(page).getByRole('region', { name: 'Ändra anteckning' })).toBeVisible()
  await inside(page).getByRole('button', { name: 'Avbryt', exact: true }).click()
  expect((await state()).modelCalls).toEqual([])
})

test('without migration 020 the game works and says what is missing', async ({ page }) => {
  await reset(sevenSessions(), true, false)
  await page.goto(play)
  await turn(page, 'I wait.', 'The wind turns.')
  await expect(page.getByRole('button', { name: 'Anteckna', exact: true })).toHaveCount(0)
  await area(page, /^Dagbok/).click()
  await expect(page.getByRole('tabpanel').getByRole('alert')).toContainText('migration 020')
})

test('a note by keyboard, from the menu on a reply', async ({ page }) => {
  await reset(greywater())
  await page.goto(play)
  await turn(page, 'I ask Toblen.', REPLY)
  await page.getByRole('button', { name: 'Spara ur texten' }).last().focus()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Koppla till person' }).focus()
  await page.keyboard.press('Enter')
  const note = quick(page)
  await expect(note.getByRole('combobox', { name: 'Koppla till person eller plats' })).toBeFocused()
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect.poll(async () => (await state()).tables.journal_entries.filter((e) => e.quote).length).toBe(1)
  expect((await state()).tables.journal_entries.find((e) => e.quote)).toMatchObject({ kind: 'quote', speaker_npc_id: TOBLEN, quote: REPLY })
})
