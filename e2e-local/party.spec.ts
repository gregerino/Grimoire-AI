// The group and the portraits, in both games. All names and numbers are test data.
import type { Page } from '@playwright/test'
import { area, D, dagbok, heading, inside, journal, L } from './panel'
import { expect, input, pictures, reset, state, step, test, turn, uuid } from './setup'
import { LS } from './survivor'

const SIDE = uuid(1)
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/shots/${name}.png` })
const LONG = 'Överstelöjtnant Wolfeschlegelsteinhausenbergerdorff af Långnamn'
const DND_NUMBERS = {
  source: 'Priest', maxHp: 27, hp: 27, ac: 13, abilities: { str: 16, dex: 10, con: 12, int: 13, wis: 16, cha: 13 }, skills: { Medicine: 7, Perception: 5 }, zeroHp: 'saves',
  attacks: [{ name: 'Mace', bonus: 5, dice: '1d6', flat: 3, damageType: 'bludgeoning' }], spells: [{ name: 'Healing Word', level: 1, time: 'bonus', feet: 60, heal: { dice: '2d4', more: '2d4', bonus: 3 } }], slots: { 1: 2 },
}
const LS_NUMBERS = { class: 'survivor', bio: {}, known: { health: 17, maxHealth: 25, skills: { medicine: { modifier: 3, die: 10 } } }, gear: [{ item: 'kits', count: 1 }, { item: 'Pistol', count: 1, loaded: 3 }] }

const games = [
  { name: 'dnd', campaign: SIDE, seed: dagbok, person: D.hester, called: 'Hester Vale', numbers: DND_NUMBERS, title: 'Ditt sällskap', own: 'Din karaktär', values: 'Värden', gear: 'Magi & utrustning', hp: '27 / 27 HP · AC 13' },
  { name: 'last-standing', campaign: LS, seed: journal, person: L.man, called: 'Mannen i kedjor', numbers: LS_NUMBERS, title: 'Din grupp', own: 'Din överlevare', values: 'Färdigheter', gear: 'Utrustning', hp: '17 / 25 HP' },
]
const open = (page: Page, campaign: string) => page.goto(`/campaign/${campaign}/play`)
const group = (page: Page) => area(page, /^Gruppen/)
const looks = (campaign: string, npc: string, description = 'grått hår, en röd halsduk') => ({ id: uuid(900), campaign_id: campaign, npc_id: npc, version: 1, description, source: 'scene', message_id: null, created_at: new Date().toISOString() })
const without = (tables: ReturnType<typeof dagbok>, id: string) => { tables.npcs.find((n) => n.id === id)!.portrait_url = null; for (const c of tables.campaigns) c.image_generation_enabled = true; return tables }
async function join(page: Page, g: (typeof games)[number]) {
  await step('profile', g.numbers)
  await turn(page, 'Följ med mig.', 'Regnet faller. Svaret är ja.', { party: [{ npcId: g.person, change: 'join', role: 'companion' }] })
}

for (const g of games) {
  test(`${g.name}: from asking for company to an instruction, and nothing by itself`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await reset(without(g.seed(), g.person))
    await open(page, g.campaign)
    await group(page).click()
    await expect(heading(page, g.title)).toBeVisible()
    await expect(inside(page).getByText('Du reser ensam')).toBeVisible()
    await shot(page, `${g.name}-grupp-ensam-1440`)

    // The known person, in the world.
    await inside(page).getByRole('button', { name: 'Personer i Världen' }).click()
    await inside(page).getByRole('button', { name: new RegExp(g.called) }).first().click()
    await expect(heading(page, g.called)).toBeVisible()
    await shot(page, `${g.name}-personkort-1440`)
    await input(page).fill('Jag lägger ifrån mig lyktan.')
    await inside(page).getByRole('button', { name: 'Fråga om sällskap' }).click()
    await expect(input(page)).toHaveValue(new RegExp(`^Jag lägger ifrån mig lyktan\\.\\n${g.called}, .*\\?$`))
    await inside(page).getByRole('button', { name: 'Ta tillbaka' }).click()
    await expect(input(page)).toHaveValue('Jag lägger ifrån mig lyktan.')
    const before = await state()
    expect(before.modelCalls).toEqual([])
    expect(before.writes).toEqual([])
    expect(before.pictures).toEqual([])

    await join(page, g)
    await group(page).click()
    const row = inside(page).getByRole('listitem', { name: g.called })
    await expect(row).toContainText('Följeslagare')
    await expect(row).toContainText(g.hp, { timeout: 10_000 })
    await shot(page, `${g.name}-gruppen-1440`)

    // Words to begin from: the cursor stays, and only sending starts a turn.
    await input(page).fill('Jag väntar vid porten.')
    await input(page).evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(3, 3))
    await row.getByRole('button', { name: /^Ge instruktion/ }).click()
    await shot(page, `${g.name}-instruktion-1440`)
    const asked = (await state()).modelCalls.length
    await inside(page).getByRole('button', { name: 'Håll utkik' }).click()
    await expect(input(page)).toHaveValue(`Jag väntar vid porten.\n${g.called}, håll utkik.`)
    await expect.poll(() => input(page).evaluate((el: HTMLTextAreaElement) => el.selectionStart)).toBe(3)
    expect((await state()).modelCalls).toHaveLength(asked)

    // The card and its tabs.
    await page.keyboard.press('Escape')
    await row.getByRole('button', { name: new RegExp(`^${g.called}`) }).click()
    await inside(page).getByRole('tab', { name: g.values }).click()
    await shot(page, `${g.name}-varden-1440`)
    await page.keyboard.press('ArrowRight')
    await expect(inside(page).getByRole('tab', { name: g.gear })).toHaveAttribute('aria-selected', 'true')
    await shot(page, `${g.name}-utrustning-1440`)
    await expect(input(page)).toHaveValue(/håll utkik/)
    expect((await state()).tables.npcs).toHaveLength(g.seed().npcs.length)
    expect((await state()).pictures).toEqual([])
  })

  test(`${g.name}: someone who is down comes first, with only the care there is`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await reset(g.seed())
    await open(page, g.campaign)
    await join(page, g)
    // Fresh numbers, so they fall.
    await step('plan', { round: false, acts: [{ who: 'world', do: 'harm', target: g.person, dice: g.name === 'dnd' ? '1d4' : '20d6', flat: g.name === 'dnd' ? 27 : 0, reason: 'Taket rasar' }] })
    await turn(page, 'Akta dig!', 'Taket rasar ner över golvet.')
    await expect(page.getByText('Så avgjordes det').last()).toBeVisible()
    await group(page).click()
    const row = inside(page).getByRole('listitem', { name: g.called })
    await expect(row).toContainText(g.name === 'dnd' ? 'Döende' : 'Nere, behöver vård')
    await expect(row.getByRole('button', { name: /^Ge instruktion/ })).toHaveCount(0)
    // Above the player's own character.
    expect((await row.boundingBox())!.y).toBeLessThan((await inside(page).getByRole('region', { name: g.own }).boundingBox())!.y)
    await expect(row.getByRole('button', { name: 'Ge vård' })).toHaveCount(g.name === 'dnd' ? 1 : (await state()).tables.game_states?.some((s) => ((s.data as { kits: number }).kits ?? 0) > 0) ? 1 : 0)
    await shot(page, `${g.name}-nere-1440`)
  })

  for (const [width, height] of [[1440, 900], [1280, 720], [1024, 768], [390, 844]] as const) {
    test(`${g.name}: ${width} px fits, with long names and no pictures`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      const seed = without(g.seed(), g.person)
      seed.npcs.find((n) => n.id === g.person)!.name = LONG
      await reset(seed)
      await open(page, g.campaign)
      await join(page, { ...g, called: LONG })
      await group(page).click()
      await expect(inside(page).getByRole('listitem', { name: LONG })).toContainText('HP', { timeout: 10_000 })
      const tabs = page.getByRole('tablist', { name: 'Panelens flikar' }).getByRole('tab')
      const close = page.getByRole('button', { name: 'Stäng', exact: true })
      const tops = await Promise.all([tabs.nth(0), tabs.nth(1), tabs.nth(2), close].map(async (x) => (await x.boundingBox())!))
      expect(new Set(tops.map((b) => Math.round((b.y + b.height / 2) / 8))).size).toBe(1)
      expect(tops[3].x + tops[3].width).toBeLessThanOrEqual(width)
      // Every tab says its whole name.
      const cut = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.side-tab span, .side-nav')].filter((el) => {
        const text = document.createRange()
        text.selectNodeContents(el)
        return el.offsetParent && text.getBoundingClientRect().width > el.getBoundingClientRect().width + 0.1
      }).map((el) => el.textContent))
      expect(cut).toEqual([])
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
      expect(await inside(page).evaluate((el) => [...el.querySelectorAll<HTMLElement>('*')].filter((x) => x.offsetParent && x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowX === 'auto').length)).toBe(0)
      const small = await inside(page).evaluate((el) => [...el.querySelectorAll('button, summary')].filter((b) => (b as HTMLElement).offsetParent && b.getBoundingClientRect().height < 44).map((b) => b.textContent))
      expect(small).toEqual([])
      if (width >= 1024) await expect(input(page)).toBeVisible()
      else expect((await page.locator('.side-panel').boundingBox())!.y).toBeGreaterThan(30)
      await shot(page, `${g.name}-grupp-lang-${width}`)
      if (width === 390) {
        await inside(page).getByRole('button', { name: /^Ge instruktion/ }).click()
        await inside(page).getByRole('button', { name: 'Stanna i skydd' }).click()
        await inside(page).getByRole('button', { name: 'Till spelfältet' }).click()
        await expect(input(page)).toBeFocused()
        await expect(input(page)).toHaveValue(/stanna i skydd\.$/)
      }
    })
  }

  test(`${g.name}: one picture for one person, made only when asked`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const seed = without(g.seed(), g.person)
    seed.npc_appearances = [looks(g.campaign, g.person)]
    await reset(seed)
    await open(page, g.campaign)
    await input(page).fill('Mitt utkast')
    // Straight from the name in the story.
    await page.getByRole('button', { name: g.called }).or(page.locator('.story-name').first()).first().click()
    await pictures({ ms: 1500 })
    await inside(page).getByRole('button', { name: /^Generera bild/ }).click()
    // The card may be closed while it is being made.
    await page.getByRole('button', { name: 'Stäng', exact: true }).click()
    await expect.poll(async () => (await state()).tables.npcs.find((n) => n.id === g.person)!.portrait_url, { timeout: 8000 }).toBeTruthy()
    const made = await state()
    expect(made.pictures).toHaveLength(1)
    expect(made.pictures[0]).toContain('röd halsduk')
    expect(made.modelCalls).toEqual([])
    await area(page, 'Världen').click()
    const { portrait_url: url } = made.tables.npcs.find((n) => n.id === g.person)!
    await expect(inside(page).locator(`img[src="${url}"]`).first()).toBeVisible()
    await expect(input(page)).toHaveValue('Mitt utkast')

    // A new version is a question. No keeps the old one.
    await page.locator('.story-name').first().click()
    await inside(page).getByRole('button', { name: /^Generera ny bild/ }).click()
    const question = inside(page).getByRole('group', { name: 'Ny bild att ta ställning till' })
    await expect(question).toBeVisible({ timeout: 8000 })
    await shot(page, `${g.name}-ny-bild-1440`)
    await question.getByRole('button', { name: 'Behåll den gamla' }).click()
    await expect(question).toHaveCount(0)
    expect((await state()).tables.npcs.find((n) => n.id === g.person)!.portrait_url).toBe(url)
    // Yes changes it everywhere.
    await inside(page).getByRole('button', { name: /^Generera ny bild/ }).click()
    await question.getByRole('button', { name: 'Använd den nya' }).click()
    await expect.poll(async () => (await state()).tables.npcs.find((n) => n.id === g.person)!.portrait_url).not.toBe(url)
    await expect(inside(page).locator(`img[src="${url}"]`)).toHaveCount(0)
  })
}

test('a picture that fails keeps the old one, and nothing known leads to a choice of passage', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const seed = without(dagbok(), D.hester)
  seed.npcs.find((n) => n.id === D.hester)!.description = null
  await reset(seed)
  await open(page, SIDE)
  await page.locator('.story-name').first().click()
  await inside(page).getByRole('button', { name: /^Generera bild/ }).click()
  const choice = inside(page).getByRole('group', { name: 'Välj beskrivning' })
  await expect(choice).toBeVisible()
  expect((await state()).pictures).toEqual([])
  await step('appearance', 'NONE')
  await choice.getByRole('button', { name: /vecklar ut/ }).click()
  await expect(inside(page).getByRole('alert')).toContainText('säger inte hur')
  await pictures({ fail: true })
  await step('appearance', 'vecklar ut ritningen')
  await choice.getByRole('button', { name: /vecklar ut/ }).click()
  await expect(inside(page).getByRole('alert')).toContainText('försöka igen')
  expect((await state()).tables.npcs.find((n) => n.id === D.hester)!.portrait_url).toBeNull()
})

test('a D&D fight has the companion in the order, with their own numbers', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const g = games[0]
  await reset(g.seed())
  await open(page, SIDE)
  await join(page, g)
  await turn(page, 'Jag drar svärdet.', 'Något rör sig i kammaren.', { combatStart: { enemies: [{ name: 'Skugga', initiative: 9, hp: { current: 12, max: 12 }, ac: 12 }], playerInitiative: 11 } })
  // The tracker opens by itself when a fight begins.
  await expect(page.getByText('I sällskapet')).toBeVisible()
  await step('plan', { round: true, acts: [{ who: 'enemy-Skugga-0', do: 'strike', target: D.hester, with: 'Klo', bonus: 19, dice: '1d4', flat: 2, damageType: 'necrotic' }] })
  await turn(page, 'Jag väntar.', 'Skuggan sluter sig om henne.')
  await expect.poll(async () => { const p = (await state()).tables.party_states[0].data as { profiles: Record<string, { profile: { hp: number } }> }; return p.profiles[D.hester].profile.hp }).toBeLessThanOrEqual(27)
  await group(page).click()
  await expect(inside(page).getByRole('listitem', { name: g.called })).toContainText('Initiativ')
  await expect(inside(page).getByText(/Skugga anfaller .*(träffar|missar)/)).toBeVisible()
  await shot(page, 'dnd-strid-1440')
})

test('a lost connection is explained and can be tried again, and a missing migration stops nothing', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await reset(dagbok())
  await page.route('**/api/party/**', (route) => route.abort())
  await open(page, SIDE)
  await group(page).click()
  await expect(inside(page).getByRole('alert')).toContainText('kunde inte hämtas')
  await page.unroute('**/api/party/**')
  await inside(page).getByRole('button', { name: 'Försök igen' }).click()
  await expect(heading(page, 'Ditt sällskap')).toBeVisible()

  await reset(dagbok(), true, true, true, false)
  await page.reload()
  await group(page).click()
  await expect(inside(page).getByRole('alert')).toContainText('migration 022')
  await turn(page, 'Jag går vidare.', 'Vägen är tom.')
})

test('the group can be used with the keyboard alone', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await reset(dagbok())
  await open(page, SIDE)
  await area(page, 'Dagbok').click()
  await page.getByRole('tab', { name: 'Dagbok' }).focus()
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('tab', { name: 'Gruppen' })).toBeFocused()
  await expect(heading(page, 'Ditt sällskap')).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('tab', { name: 'Dagbok' })).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Escape')
  await expect(page.locator('.side-panel')).toHaveCount(0)
})

test('a reload keeps the group and the draft, and the other game has a group of its own', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const [d, l] = games
  // Both campaigns in one account, with a person of the same name in each.
  const seed = dagbok()
  const other = journal()
  other.npcs.find((n) => n.id === l.person)!.name = d.called
  for (const [table, rows] of Object.entries(other)) {
    const known = new Set((seed[table] ?? []).map((r) => r.id ?? r.campaign_id))
    seed[table] = [...(seed[table] ?? []), ...rows.filter((r) => !known.has(r.id ?? r.campaign_id))]
  }
  await reset(seed)
  await open(page, d.campaign)
  await join(page, d)
  await input(page).fill('Ett halvt utkast')
  const saved = (await state()).tables.party_states
  await page.reload()
  await expect(input(page)).toHaveValue('Ett halvt utkast')
  await group(page).click()
  await expect(inside(page).getByRole('listitem', { name: d.called })).toContainText(d.hp, { timeout: 10_000 })
  expect((await state()).tables.party_states.map((r) => r.campaign_id)).toEqual(saved.map((r) => r.campaign_id))

  await open(page, l.campaign)
  await expect(input(page)).toHaveValue('')
  await group(page).click()
  await expect(heading(page, l.title)).toBeVisible()
  await expect(inside(page).getByText('Du reser ensam')).toBeVisible()
  await expect(inside(page)).not.toContainText('AC')
})
