import { expect, reset, test, turn } from './setup'
import { bothGames, DND, lsPlay } from './survivor'

for (const [name, path, label, voiceId] of [
  ['Last Standing', lsPlay, 'Joel Miller', 'lime-fern-6875__joel_miller'],
  ['D&D', `/campaign/${DND}/play`, 'Amelia Tyler / BG3', 'lime-fern-6875__amelia_tyler_bg3'],
]) {
  test(`${name} is read by ${label}, in the story and in the preview`, async ({ page }) => {
    const asked: { text: string; voiceId?: string }[] = []
    await page.route('**/api/tts/stream', (route) => {
      asked.push(route.request().postDataJSON())
      return route.fulfill({ contentType: 'audio/mpeg', body: '' })
    })
    // A voice saved by an older version of the app must not win.
    await page.addInitScript(() => localStorage.setItem('grimoire-speech', JSON.stringify({ state: { enabled: true, autoRead: true, defaultVoiceId: 'old-voice' }, version: 0 })))
    await reset(bothGames())
    await page.goto(path)
    await turn(page, 'I listen.', 'The house is silent.')
    await expect.poll(() => asked.map((a) => a.text)).toContain('The house is silent.')

    await page.getByRole('button', { name: 'Inställningar', exact: true }).first().click()
    await page.getByRole('tab', { name: 'Ljud', exact: true }).click()
    await expect(page.getByText(label, { exact: true })).toBeVisible()
    const before = asked.length
    await page.getByRole('button', { name: 'Lyssna', exact: true }).click()
    await expect.poll(() => asked.length).toBeGreaterThan(before)
    expect(new Set(asked.map((a) => a.voiceId))).toEqual(new Set([voiceId]))
  })
}

test('says that the voice is out of credits, and the story goes on', async ({ page }) => {
  await page.route('**/api/tts/stream', (route) => route.fulfill({ status: 402, json: { error: 'no credits', code: 'voice_credits' } }))
  await page.addInitScript(() => localStorage.setItem('grimoire-speech', JSON.stringify({ state: { enabled: true, autoRead: true }, version: 0 })))
  await reset(bothGames())
  await page.goto(lsPlay)
  await turn(page, 'I listen.', 'The house is silent.')
  const notice = page.getByRole('alert').filter({ hasText: 'krediterna hos rösttjänsten är slut' })
  await expect(notice).toBeVisible()
  await expect(page.getByText('The house is silent.')).toBeVisible()
  await notice.getByRole('button', { name: 'Stäng meddelandet' }).click()
  await expect(notice).toBeHidden()
})
