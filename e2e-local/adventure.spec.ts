import { daysAgo, expect, input, OTHER, reply, reset, sevenSessions, state, test, turn, USER, uuid } from './setup'

const C = uuid(1)
const play = `/campaign/${C}/play`
const count = async (table: string) => (await state()).tables[table]?.length ?? 0

/** What a page view may never do. */
async function untouched(work: () => Promise<unknown>) {
  const before = await state()
  await work()
  const after = await state()
  expect(after.writes).toEqual(before.writes)
  expect(after.modelCalls).toEqual(before.modelCalls)
}

test.describe('1. start page', () => {
  test('an empty account is led to its first campaign', async ({ page }) => {
    await reset({})
    await page.goto('/dashboard')
    await page.getByRole('button', { name: 'Skapa din första kampanj' }).click()
    await expect(page.getByRole('heading', { name: 'Vilket spel?' })).toBeVisible()
  })

  test('a new campaign with a ready character waits for the player', async ({ page }) => {
    await reset({ campaigns: [{ id: C, user_id: USER, name: 'Fresh Start', character_name: 'Mira', character_class: 'Ranger', description: 'A quiet coast.' }] })
    await page.goto('/dashboard')
    await untouched(async () => {
      await page.getByRole('link', { name: 'Börja äventyret' }).click()
      await expect(page.getByTestId('intro-new')).toContainText('Mira')
      await expect(input(page)).toBeEnabled()
      await page.reload()
      await expect(page.getByTestId('intro-new')).toBeVisible()
    })
    expect(await count('sessions')).toBe(0)
  })

  test('an older campaign with gaps in its history still opens', async ({ page }) => {
    await reset({
      campaigns: [{ id: C, user_id: USER, name: 'Old Tale', character_name: null, current_location_id: uuid(999) }],
      sessions: [{ id: uuid(11), campaign_id: C, title: null, summary: null, started_at: daysAgo(200), ended_at: daysAgo(199) }],
    })
    await page.goto('/dashboard')
    await page.getByRole('link', { name: 'Fortsätt äventyret' }).click()
    await expect(page.locator('[data-testid^="intro-"]')).toBeVisible()
    await expect(page.locator('body')).not.toContainText(/undefined|null|NaN/)
  })

  test('the campaign played last comes first, whatever was edited last', async ({ page }) => {
    const older = sevenSessions()
    await reset({
      ...older,
      campaigns: [
        { id: uuid(2), user_id: USER, name: 'Edited Yesterday', updated_at: daysAgo(0), created_at: daysAgo(300) },
        ...older.campaigns,
        { id: uuid(3), user_id: OTHER, name: 'Somebody Else' },
      ],
      sessions: [...older.sessions, { id: uuid(30), campaign_id: uuid(2), summary: 'Old.', started_at: daysAgo(290), ended_at: daysAgo(289) }],
    })
    await page.goto('/dashboard')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('The Lantern Coast')
    await expect(page.getByRole('link', { name: /^Edited Yesterday/ })).toBeVisible()
    await expect(page.locator('body')).not.toContainText('Somebody Else')
    await page.getByRole('link', { name: 'Läs dagboken' }).click()
    await expect(page.getByRole('heading', { name: 'Chapter title 7' })).toBeVisible()
  })
})

test('2. seven ended sessions open at the right place, without an introduction', async ({ page }) => {
  await reset(sevenSessions())
  await page.goto('/dashboard')
  await untouched(async () => {
    await page.getByRole('link', { name: 'Fortsätt äventyret' }).click()
    const intro = page.getByTestId('intro-returning')
    await expect(intro.getByRole('heading')).toHaveText('Old Mill')
    await expect(intro).toContainText('You promised Alma to look for her brother.')
    await expect(intro).toContainText('Do you follow the tracks north?')
  })
  await turn(page, 'I follow the tracks.', 'You follow the tracks north.')
  expect(await count('sessions')).toBe(8)
  const { modelCalls } = await state()
  expect(modelCalls[0].system).toContain('Closing words 7')
})

test('3. a waiting roll survives a reload, without duplicates', async ({ page }) => {
  await reset(sevenSessions())
  await page.goto(play)
  await turn(page, 'I climb.', 'The ledge crumbles. Roll a Dexterity saving throw.', undefined, '\n```suggestions\n["Grab the rope", "Jump back"]\n```')
  await expect(page.getByLabel(/^Slå: /)).toBeVisible()
  await page.getByLabel(/^Slå: /).fill('17')
  const messages = await count('messages')
  await untouched(async () => {
    await page.reload()
    await expect(page.getByLabel(/^Slå: /)).toHaveValue('17')
    await expect(page.getByText('The ledge crumbles.')).toHaveCount(1)
    await expect(page.getByRole('button', { name: 'Grab the rope' })).toBeVisible()
  })
  expect(await count('messages')).toBe(messages)
  await reply('You hold on.')
  await page.getByRole('button', { name: 'Skicka slaget' }).click()
  await expect(page.getByText('You hold on.')).toBeVisible()
  await expect.poll(() => count('messages')).toBe(messages + 2)
  expect(await count('sessions')).toBe(8)
})

test('4. a promise returns once and is then settled', async ({ page }) => {
  await reset(sevenSessions())
  await page.goto(play)
  await turn(page, 'I promise.', 'She nods.', { storyThreads: [{ action: 'open', kind: 'promise', summary: 'You promised Alma to find her brother.', people: ['Alma Rosenthal'], secret: 'HIDDEN-PLAN' }] })
  const thread = async () => (await state()).tables.story_threads[0] as { id: string; status: string }
  const ref = (await thread()).id.slice(0, 8)
  await turn(page, 'I walk on.', 'A stranger wears his coat.', { storyThreads: [{ action: 'surface', id: ref }] })
  expect((await thread()).status).toBe('surfaced')
  await turn(page, 'I bring him home.', 'He embraces his sister.', { storyThreads: [{ action: 'resolve', id: ref, outcome: 'You brought him home.' }] })
  expect((await thread()).status).toBe('resolved')
  await turn(page, 'I rest.', 'A calm night.')
  const calls = (await state()).modelCalls
  expect(calls.at(-1)!.system).toMatch(/Settled[\s\S]*You brought him home/)
  await expect(page.locator('body')).not.toContainText('HIDDEN-PLAN')
})

test('5. similar names are a question for the player, within one campaign', async ({ page }) => {
  const seed = sevenSessions()
  seed.campaigns.push({ id: uuid(2), user_id: USER, name: 'Second Tale' })
  seed.npcs.push({ id: uuid(61), campaign_id: uuid(2), name: 'Alma Rosenthal', description: 'OTHER-CAMPAIGN' })
  await reset(seed)
  await page.goto(play)
  await turn(page, 'I wave back.', 'A woman waves.', { npcInteraction: { npcName: 'Alma Rosental', type: 'conversation', summary: 'She sold you bread.', sentiment: 'positive' } })
  await expect.poll(async () => (await count('npc_reviews')) + (await count('npc_interaction_logs'))).toBeGreaterThan(1)
  await page.getByRole('button', { name: 'Världen' }).click()
  await page.getByRole('tab', { name: 'Personer' }).click()
  await expect(page.getByText('You promised Alma to find her brother.')).toBeVisible()
  await expect(page.locator('body')).not.toContainText('OTHER-CAMPAIGN')
  if (await count('npc_reviews')) {
    await page.getByRole('region', { name: 'Vem är vem?' }).getByRole('button', { name: /^Alma Rosenthal/ }).click()
    await expect(page.getByRole('region', { name: 'Vem är vem?' })).toHaveCount(0)
  }
  const logs = (await state()).tables.npc_interaction_logs
  expect(logs.filter((l) => l.npc_id === uuid(60))).toHaveLength(2)
  expect(logs.filter((l) => l.npc_id === uuid(61))).toHaveLength(0)
  // Undiscovered places are not listed.
  await page.getByRole('tab', { name: 'Platser' }).click()
  await expect(page.getByText('Old Mill').first()).toBeVisible()
  await expect(page.getByText('Sunken Vault')).toHaveCount(0)
})

test('6. a suggestion fills the field, is never sent by itself and never replaces a draft unasked', async ({ page }) => {
  await reset(sevenSessions())
  await page.goto(play)
  await turn(page, 'I look around.', 'Two paths.', undefined, '\n```suggestions\n["Take the left path", "Wait"]\n```')
  const idea = page.getByRole('button', { name: 'Take the left path' })
  await untouched(async () => {
    await idea.click()
    await expect(input(page)).toHaveValue('Take the left path')
    await input(page).fill('My own plan')
    await idea.click()
    await expect(input(page)).toHaveValue('My own plan')
    await page.getByRole('button', { name: 'Behåll mitt' }).click()
    await expect(input(page)).toHaveValue('My own plan')
    await page.reload()
    await expect(input(page)).toHaveValue('My own plan')
  })
  await page.getByRole('button', { name: 'Tärningsslag' }).click()
  await page.getByRole('button', { name: 'Slå T20' }).click()
  await expect(page.locator('#roll')).toHaveValue(/^\d+$/)
  await expect(page.getByRole('button', { name: /Tala in/ })).toBeVisible()
})

test('6b. dictated text is added to the draft and waits', async ({ page }) => {
  await page.addInitScript(() => {
    class Recognition {
      onresult: ((e: unknown) => void) | null = null
      onstart: (() => void) | null = null
      onend: (() => void) | null = null
      start() {
        this.onstart?.()
        setTimeout(() => this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: 'jag lyssnar vid dörren' }], { isFinal: true })] }), 50)
      }
      stop() { this.onend?.() }
      abort() { this.onend?.() }
    }
    Object.assign(window, { SpeechRecognition: Recognition, webkitSpeechRecognition: Recognition })
  })
  await reset(sevenSessions())
  await page.goto(play)
  await untouched(async () => {
    await input(page).fill('Först')
    await page.getByRole('button', { name: /Tala in/ }).click()
    await expect(input(page)).toHaveValue(/Först jag lyssnar vid dörren/i)
  })
})

test('7. an old chapter can be read without changing anything', async ({ page }) => {
  await reset(sevenSessions())
  await page.goto(play)
  await expect(page.getByTestId('intro-returning')).toBeVisible()
  await untouched(async () => {
    await page.getByRole('button', { name: 'Dagbok', exact: true }).click()
    await page.getByRole('tab', { name: 'Kapitel' }).click()
    await page.getByRole('button', { name: /Chapter title 7/ }).click()
    const chapter = page.getByRole('main')
    await expect(chapter).toContainText('Rain fell over the Old Mill.')
    await expect(chapter).not.toContainText('*')
    const name = chapter.getByRole('button', { name: 'Alma', exact: true }).first()
    await name.click()
    await expect(page.getByRole('dialog', { name: 'Alma Rosenthal' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'Alma Rosenthal' })).toHaveCount(0)
    await page.goto(play)
    await expect(page.getByTestId('intro-returning')).toContainText('Do you follow the tracks north?')
  })
  expect((await state()).tables.campaigns[0]).toMatchObject({ world_day: 9, world_hour: 19 })
})

test('before migration 018 the campaign still opens and plays', async ({ page }) => {
  await reset(sevenSessions(), false)
  await page.goto(play)
  await expect(page.locator('[data-testid^="intro-"]')).toBeVisible()
  await turn(page, 'I wait.', 'The wind turns.')
  await page.getByRole('button', { name: 'Världen' }).click()
  await page.getByRole('tab', { name: 'Personer' }).click()
  await expect(page.getByText('Alma Rosenthal')).toBeVisible()
})

test('ending a chapter writes it once and opens it', async ({ page }) => {
  await reset(sevenSessions())
  await page.goto(play)
  await turn(page, 'I listen.', 'The bells ring.')
  await reply(JSON.stringify({ title: 'Bells', summary: 'The bells rang.', recap: 'Bells rang.', open_question: 'Who rang them?' }))
  await page.getByRole('button', { name: /Avsluta/ }).first().click()
  await expect(page).toHaveURL(/chapter=/)
  expect((await state()).tables.sessions.filter((s) => s.ended_at)).toHaveLength(8)
})
