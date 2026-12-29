import { expect, test as base, type Page } from '@playwright/test'

const MOCK = `http://localhost:${54330 + Number(process.env.SLOT ?? 0)}`
export const USER = '00000000-0000-4000-8000-000000000001'
export const OTHER = '00000000-0000-4000-8000-000000000002'

type Row = Record<string, unknown>
export type Tables = Record<string, Row[]>
interface State { tables: Tables; writes: { method: string; table: string }[]; modelCalls: { url: string; system: string }[]; pictures: string[] }

const post = (path: string, body: unknown) => fetch(MOCK + path, { method: 'POST', body: JSON.stringify(body) })
export const reset = (tables: Tables, migrated = true, journal = true, images = true, party = true) => post('/control/reset', { tables, migrated, journal, images, party })
/** Every request for these tables fails until the list is emptied. */
export const breakTables = (...tables: string[]) => post('/control/break', { tables })
export const removeRow = (table: string, id: string) => post('/control/remove', { table, id })
export const reply = (text: string, state?: object) =>
  post('/control/reply', { text: state ? `${text}\n\`\`\`gamestate\n${JSON.stringify(state)}\n\`\`\`` : text })
/** What the steps around the story answer: the companions' plan, someone's numbers, or how they look. */
export const step = (kind: 'plan' | 'profile' | 'appearance', answer: string | object) => post('/control/step', { kind, text: typeof answer === 'string' ? answer : JSON.stringify(answer) })
export const pictures = (how: { ms?: number; fail?: boolean }) => post('/control/pictures', how)
export const delayReplies = (ms: number) => post('/control/delay', { ms })
export const state = async (): Promise<State> => (await fetch(`${MOCK}/control/state`)).json()

export const uuid = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`
export const daysAgo = (days: number, hour = 0) => new Date(Date.now() - days * 86_400_000 + hour * 3_600_000).toISOString()

/** Signed in, cookies answered, and nothing outside this computer reachable. */
export const test = base.extend<{ outside: string[] }>({
  outside: [async ({ page }, use) => {
    const outside: string[] = []
    await page.context().route((url) => !['localhost', '127.0.0.1'].includes(url.hostname), (route) => {
      outside.push(route.request().url())
      return route.abort()
    })
    await page.addInitScript((id) => {
      if (!location.hash.includes('ask-consent')) {
        localStorage.setItem('grimoire-consent', JSON.stringify({ version: 1, decidedAt: new Date().toISOString(), diagnostics: false }))
      }
      const user = { id, aud: 'authenticated', email: 'player@example.test', user_metadata: {}, app_metadata: {} }
      localStorage.setItem('sb-localhost-auth-token', JSON.stringify({
        access_token: `user:${id}`, refresh_token: 'r', token_type: 'bearer', expires_in: 360000, expires_at: Math.floor(Date.now() / 1000) + 360000, user,
      }))
    }, USER)
    await use(outside)
    expect(outside, 'requests to other hosts').toEqual([])
  }, { auto: true }],
})
export { expect }

export const input = (page: Page) => page.getByRole('textbox', { name: 'Vad gör du?' })

/** One full turn, finished when the reply is stored and the field is free again. */
export async function turn(page: Page, say: string, text: string, gameState?: object, extra = '') {
  await reply(text + extra, gameState)
  const before = (await state()).tables.messages?.length ?? 0
  await input(page).fill(say)
  await input(page).press('Enter')
  await expect(page.getByText(text)).toBeVisible()
  await expect.poll(async () => (await state()).tables.messages.length).toBe(before + 2)
  await expect(page.locator('[aria-label="Skicka"] .animate-spin')).toHaveCount(0)
}

/** A campaign with seven finished chapters, the last one with a recap. */
export function sevenSessions(id = uuid(1), over: Row = {}): Tables {
  const mill = uuid(50)
  const alma = uuid(60)
  return {
    campaigns: [{
      id, user_id: USER, name: 'The Lantern Coast', character_name: 'Mira Solberg', character_class: 'Ranger', character_level: 4,
      current_location_id: mill, world_day: 9, world_hour: 19, current_hp: 21, max_hp: 30, created_at: daysAgo(60), ...over,
    }],
    world_locations: [
      { id: mill, campaign_id: id, name: 'Old Mill', type: 'building', status: 'visited', discovered: true, created_at: daysAgo(50) },
      { id: uuid(51), campaign_id: id, name: 'Sunken Vault', type: 'ruin', status: 'undiscovered', discovered: false, created_at: daysAgo(50) },
    ],
    npcs: [{ id: alma, campaign_id: id, name: 'Alma Rosenthal', occupation: 'Miller', disposition: 'friendly', location: 'Old Mill' }],
    npc_interaction_logs: [
      { id: uuid(70), campaign_id: id, npc_id: alma, session_id: uuid(17), interaction_type: 'conversation', summary: 'You promised Alma to find her brother.', sentiment: 'positive', created_at: daysAgo(3, 1) },
    ],
    sessions: Array.from({ length: 7 }, (_, i) => ({
      id: uuid(11 + i), campaign_id: id, title: `Chapter title ${i + 1}`,
      summary: i === 6
        ? '*Rain fell* over the Old Mill.\n\nAlma asked for help, and **I promised** to find her brother.\n\nWe left at dusk.'
        : `Events of chapter ${i + 1}.`,
      recap: i === 6 ? 'You promised Alma to look for her brother.' : null,
      open_question: i === 6 ? 'Do you follow the tracks north?' : null,
      started_at: daysAgo(21 - i * 3), ended_at: daysAgo(21 - i * 3, 2), created_at: daysAgo(21 - i * 3),
    })),
    messages: Array.from({ length: 7 }, (_, i) => ({
      id: uuid(80 + i), campaign_id: id, session_id: uuid(11 + i), role: 'assistant', content: `Closing words ${i + 1}.`, created_at: daysAgo(21 - i * 3, 1),
    })),
  }
}
