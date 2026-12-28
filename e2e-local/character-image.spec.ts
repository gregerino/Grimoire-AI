import type { Page } from '@playwright/test'
import { breakTables, expect, reset, state, test } from './setup'
import { bothGames, DND, LS, lsPlay } from './survivor'

const images = async () => (await state()).tables.character_images ?? []
const choose = (page: Page, file: { name: string; mimeType: string; buffer: Buffer }) => page.getByLabel('Välj en bild på karaktären').setInputFiles(file)

/** A real picture, larger than what is kept. */
async function picture(page: Page, color: string) {
  const url = await page.evaluate((fill) => {
    const canvas = document.createElement('canvas')
    canvas.width = 1200
    canvas.height = 1600
    const context = canvas.getContext('2d')!
    context.fillStyle = fill
    context.fillRect(0, 0, 1200, 1600)
    return canvas.toDataURL('image/png')
  }, color)
  return { name: 'me.png', mimeType: 'image/png', buffer: Buffer.from(url.split(',')[1], 'base64') }
}

for (const [game, id, name, tab] of [['D&D', DND, 'Mira Solberg', 'Karaktär'], ['Last Standing', LS, 'Vera', 'Överlevare']] as const) {
  test(`${game}: add, keep, change and remove a picture`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await reset(bothGames())
    await page.goto(`/campaign/${id}`)
    await page.getByRole('tab', { name: tab }).click()
    await expect(page.getByRole('button', { name: 'Lägg till bild' })).toBeEnabled()
    await choose(page, await picture(page, '#a03020'))
    const shown = page.getByRole('img', { name: `Bild på ${name}` })
    await expect(shown).toBeVisible()
    expect(await shown.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([576, 768])
    const [first] = await images()
    expect(first.campaign_id).toBe(id)
    expect(first.image).toMatch(/^data:image\/jpeg;base64,/)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    await page.screenshot({ path: `test-results/shots/character-image-${id}.png` })

    await page.reload()
    await page.getByRole('tab', { name: tab }).click()
    await expect(shown).toBeVisible()
    await choose(page, await picture(page, '#203080'))
    await expect.poll(async () => (await images())[0].image).not.toBe(first.image)
    expect(await images()).toHaveLength(1)

    await page.getByRole('button', { name: 'Ta bort bilden' }).click()
    await page.getByRole('button', { name: 'Ta bort', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Lägg till bild' })).toBeVisible()
    expect(await images()).toHaveLength(0)
  })
}

/** Side by side: the name starts right of the picture and within its height. */
async function besideName(page: Page) {
  const picture = (await page.getByRole('img', { name: 'Bild på Vera' }).boundingBox())!
  const name = (await page.getByRole('heading', { name: 'Vera', exact: true }).boundingBox())!
  expect(name.x).toBeGreaterThan(picture.x + picture.width)
  expect(name.y).toBeGreaterThanOrEqual(picture.y - 8)
  expect(name.y + name.height).toBeLessThan(picture.y + picture.height)
}

test('the survivor picture stands beside the name, also when opened from the health', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await reset(bothGames())
  await page.goto(`/campaign/${LS}`)
  await page.getByRole('tab', { name: 'Överlevare' }).click()
  await choose(page, await picture(page, '#a03020'))
  await expect(page.getByRole('img', { name: 'Bild på Vera' })).toBeVisible()
  await besideName(page)
  await expect(page.getByRole('button', { name: 'Byt bild' })).toHaveCSS('opacity', '1')
  await page.screenshot({ path: 'test-results/shots/survivor-image-390.png' })
  await page.goto(lsPlay)
  await page.getByRole('button', { name: 'Öppna överlevarens läge' }).click()
  await expect(page.getByRole('img', { name: 'Bild på Vera' })).toBeInViewport()
  await besideName(page)
  await page.screenshot({ path: 'test-results/shots/survivor-image-play-390.png' })
})

test('the picture is also in the play view, in both games', async ({ page }) => {
  await reset(bothGames())
  await page.goto(lsPlay)
  await page.getByRole('button', { name: 'Överlevare', exact: true }).click()
  await choose(page, await picture(page, '#a03020'))
  await expect(page.getByRole('img', { name: 'Bild på Vera' })).toBeVisible()
  // The rest of the panel is still there, and the picture can be changed again.
  await expect(page.getByRole('heading', { name: 'Skador och vård' })).toBeVisible()
  const change = page.getByRole('button', { name: 'Byt bild' })
  await expect(change).toBeEnabled()
  await expect(change).toHaveCSS('opacity', '1')
  await page.screenshot({ path: 'test-results/shots/character-image-play.png' })
  await page.goto(`/campaign/${DND}/play`)
  await page.getByRole('button', { name: 'Karaktär', exact: true }).click()
  // Each campaign has its own.
  await expect(page.getByRole('button', { name: 'Lägg till bild' })).toBeEnabled()
})

test('a file that is no picture, and a save that fails, are explained and change nothing', async ({ page }) => {
  await reset(bothGames())
  await page.goto(`/campaign/${DND}`)
  await page.getByRole('tab', { name: 'Karaktär' }).click()
  await expect(page.getByRole('button', { name: 'Lägg till bild' })).toBeEnabled()
  await choose(page, { name: 'notes.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') })
  await expect(page.getByRole('alert')).toContainText('gick inte att läsa som bild')
  await breakTables('character_images')
  await choose(page, await picture(page, '#a03020'))
  await expect(page.getByRole('alert')).toContainText('kunde inte sparas')
  await breakTables()
  expect(await images()).toHaveLength(0)
})

test('without migration 021 the picture is hidden and the sheet still works', async ({ page }) => {
  await reset(bothGames(), true, true, false)
  await page.goto(`/campaign/${DND}`)
  await page.getByRole('tab', { name: 'Karaktär' }).click()
  await expect(page.getByText('Koppla din karaktär från D&D Beyond')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Lägg till bild' })).toHaveCount(0)
})
