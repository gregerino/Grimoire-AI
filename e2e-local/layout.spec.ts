import { type Page } from '@playwright/test'
import { unfold } from './panel'
import { daysAgo, expect, input, reset, sevenSessions, test, turn, USER, uuid } from './setup'

const LONG = 'The Extraordinarily Long Chronicle of Wolfeschlegelsteinhausenbergerdorff and Company'
const play = `/campaign/${uuid(1)}/play`
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/shots/${name}.png` })

async function noSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
}

/** The field is on screen and is what a click at its centre reaches. */
async function inputReachable(page: Page) {
  // The page reacts to a new window size a moment later.
  await expect.poll(() => input(page).evaluate((el) => {
    const box = el.getBoundingClientRect()
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
    return hit === el && box.bottom <= window.innerHeight && box.width > 120
  })).toBe(true)
}

/** Text on plain surfaces: computed colours against the nearest solid background. */
async function lowContrast(page: Page) {
  return page.evaluate(() => {
    const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
    const rgba = (color: string) => {
      canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1)
      const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data
      return [r, g, b, a / 255]
    }
    const over = (top: number[], under: number[]) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1)
    const light = (c: number[]) => {
      const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const found: string[] = []
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent!.trim()).join(' ').trim()
      if (!text || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.closest('[disabled],[aria-hidden="true"]')) continue
      const layers: number[][] = []
      for (let node: HTMLElement | null = el; node; node = node.parentElement) {
        const c = rgba(getComputedStyle(node).backgroundColor)
        if (c[3] > 0) layers.push(c)
        if (c[3] === 1) break
      }
      const background = layers.reverse().reduce((under, top) => over(top, under), [16, 18, 22, 1])
      const style = getComputedStyle(el)
      const color = over(rgba(style.color), background)
      const [a, b] = [light(color), light(background)].sort((x, y) => y - x)
      const large = parseFloat(style.fontSize) >= 24
      const ratio = (a + 0.05) / (b + 0.05)
      if (ratio < (large ? 3 : 4.5)) found.push(`${ratio.toFixed(2)} "${text.slice(0, 40)}"`)
    }
    return found
  })
}

for (const [width, height] of [[390, 844], [885, 900], [1440, 900]] as const) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height } })

    test('start page', async ({ page }) => {
      const seed = sevenSessions(uuid(1), { name: LONG, character_name: 'Wolfeschlegelsteinhausenbergerdorff af Långnamn' })
      // Pictures that no longer exist.
      seed.world_locations[0].image_url = 'http://localhost:1/missing.jpg'
      for (let i = 2; i < 6; i++) seed.campaigns.push({ id: uuid(i), user_id: USER, name: i === 3 ? LONG : `Tale ${i}`, created_at: daysAgo(100) })
      await reset(seed)
      await page.goto('/dashboard')
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(LONG)
      const button = page.getByRole('link', { name: 'Fortsätt äventyret' })
      await expect(button).toBeInViewport()
      await noSidewaysScroll(page)
      expect(await lowContrast(page)).toEqual([])
      await shot(page, `start-${width}`)
      // Keyboard only.
      for (let i = 0; i < 20 && !(await button.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab')
      await page.keyboard.press('Enter')
      await expect(page).toHaveURL(/\/play$/)
    })

    test('play view, its areas and the diary', async ({ page }) => {
      const seed = sevenSessions(uuid(1), { name: LONG })
      seed.world_locations[0].image_url = 'http://localhost:1/missing.jpg'
      seed.inventory_items = [{ id: uuid(90), campaign_id: uuid(1), name: 'Letter with an unusually long and unbroken titlethatneverseemstoend', category: 'scroll', description: 'Come alone.' }]
      seed.quests = [{ id: uuid(91), campaign_id: uuid(1), title: 'Find the brother' }]
      await reset(seed)
      await page.goto(play)
      await expect(page.getByTestId('intro-returning')).toBeVisible()
      await inputReachable(page)
      await noSidewaysScroll(page)
      expect(await lowContrast(page)).toEqual([])
      await shot(page, `intro-${width}`)

      await turn(page, 'I follow the tracks.', 'The tracks lead to a door.', {
        combatStart: { enemies: [{ name: 'Goblin', initiative: 12, hp: { current: 7, max: 7 }, ac: 13 }] },
        lootFound: [{ name: 'Silver key', category: 'treasure', rarity: 'rare', description: 'Cold to the touch.' }],
      }, `\n\n${'The night is long and the wind carries voices from the shore. '.repeat(12)}\n\`\`\`suggestions\n["Listen at the door", "Look for another way in", "Knock"]\n\`\`\``)
      await expect(page.getByText('Silver key', { exact: true })).toBeVisible()
      await inputReachable(page)
      await expect(page.getByText('The tracks lead to a door.')).toBeInViewport()
      await shot(page, `story-${width}`)
      await page.keyboard.press('Escape')

      for (const [area, tabs] of Object.entries({
        Karaktär: ['Egenskaper', 'Utrustning', 'Följeslagare', 'Läge'],
        Dagbok: ['Just nu', 'Kapitel', 'Uppdrag och mål'],
        Världen: ['Platser', 'Personer', 'Grupper'],
        Strid: [],
        Inställningar: ['Spel', 'Ljud', 'DM-minne', 'PDF-filer'],
      })) {
        const nav = page.locator('nav[aria-label="Spelets områden"]').getByRole('button', { name: new RegExp(`^${area}`) })
        if (width < 960 && (await page.getByRole('dialog').count())) await page.getByRole('dialog').getByRole('button', { name: 'Stäng', exact: true }).click()
        if ((await nav.getAttribute('aria-expanded')) !== 'true') await nav.click()
        for (const tab of tabs.length ? tabs : ['']) {
          if (tab && (area === 'Dagbok' || area === 'Världen')) await unfold(page, tab)
          else if (tab) await page.getByRole('tab', { name: tab, exact: true }).click()
          await page.waitForTimeout(150)
          await noSidewaysScroll(page)
          expect.soft(await lowContrast(page), `${area} ${tab}`).toEqual([])
          await shot(page, `area-${area}-${tab}-${width}`)
          if (width === 1440) await inputReachable(page)
        }
      }

      await page.goto(`${play}?chapter=${uuid(17)}`)
      await expect(page.getByRole('heading', { name: 'Chapter title 7' })).toBeVisible()
      await noSidewaysScroll(page)
      expect.soft(await lowContrast(page), 'diary').toEqual([])
      await shot(page, `diary-${width}`)
    })
  })
}

test('the overview page has all its sections', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await reset(sevenSessions(uuid(1), { name: LONG }))
  await page.goto(`/campaign/${uuid(1)}`)
  await expect(page.getByRole('tab')).toHaveCount(11)
  for (const tab of await page.getByRole('tab').all()) {
    await tab.click()
    await page.waitForTimeout(200)
    await noSidewaysScroll(page)
    expect.soft(await lowContrast(page), (await tab.textContent()) ?? '').toEqual([])
  }
  await shot(page, 'overview-390')
})

test('the consent question never covers the input', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await reset(sevenSessions())
  await page.goto(`${play}#ask-consent`)
  await expect(page.getByRole('dialog', { name: 'Din integritet' })).toBeVisible()
  await inputReachable(page)
})

test('the keyboard on a phone leaves the input and the latest reply visible', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await reset(sevenSessions())
  await page.goto(play)
  await turn(page, 'I listen.', 'The bells ring over the harbour.')
  await page.setViewportSize({ width: 390, height: 420 })
  await input(page).fill('I walk toward the sound')
  await inputReachable(page)
  await expect(page.getByText('The bells ring over the harbour.')).toBeInViewport()
  await shot(page, 'keyboard-390')
})

test('the interface can be used in English without touching the story', async ({ page }) => {
  await reset(sevenSessions())
  await page.goto('/dashboard')
  await page.getByRole('combobox', { name: /språk/i }).selectOption('en')
  await expect(page.getByRole('link', { name: 'Continue the adventure' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await page.reload()
  await expect(page.getByRole('link', { name: 'Continue the adventure' })).toBeVisible()
  await expect(page.locator('body')).toContainText('You promised Alma to look for her brother.')
})
