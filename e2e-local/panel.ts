// Two campaigns to try the side panel with. The names are test data.
import type { Page } from '@playwright/test'
import { daysAgo, sevenSessions, USER, uuid, type Tables } from './setup'
import { bothGames, LS } from './survivor'

export const D = { hester: uuid(60), alden: uuid(61), chapel: uuid(50), square: uuid(52), quest: uuid(91), goal: uuid(92) }
export const L = { man: uuid(560), reyes: uuid(561), deck: uuid(550), pier: uuid(551), front: uuid(552), session: uuid(511), talk: uuid(581) }
const SIDE = uuid(1)
const PORTRAITS = { ls: '/games/last-standing/skyddsrum-360.webp', dnd: '/bg-6.jpg' }

const entry = (n: number, campaign_id: string, over: object) => ({
  id: uuid(n), campaign_id, user_id: USER, kind: 'note', certainty: null, quote: null, comment: '', speaker_npc_id: null, source_kind: null, session_id: null, message_id: null,
  quote_start: null, location_id: null, world_day: 1, world_hour: 8, npc_ids: [], location_ids: [], quest_ids: [], conflict_ids: [], pinned: false, visibility: 'private', created_at: daysAgo(1), updated_at: daysAgo(1), ...over,
})
const place = (id: string, campaign_id: string, name: string, over: object = {}) => ({
  id, campaign_id, name, type: 'building', status: 'visited', discovered: true, description: null, visit_count: 1, image_url: null, parent_id: null, connected_locations: [], npcs: [], active_quests: [], notes: [], danger_level: 1, created_at: daysAgo(9), updated_at: daysAgo(2), ...over,
})
const person = (id: string, campaign_id: string, name: string, over: object = {}) => ({
  id, campaign_id, name, disposition: 'neutral', is_alive: true, description: null, race: null, occupation: null, notes: null, location: null, backstory: null, relationship: null, portrait_url: null, location_id: null, created_at: daysAgo(8), ...over,
})

export function dagbok(): Tables {
  const seed = sevenSessions(SIDE, { name: 'Journeys in Greywater', world_day: 1, world_hour: 9, player_notes: '<p>Kyrkklockan slog tretton.</p>', game_settings: { language: 'sv' } })
  seed.world_locations = [
    place(D.chapel, SIDE, 'Kapellet', { type: 'temple', image_url: '/bg-village.jpg', connected_locations: [D.square], notes: ['Dörren knarrar.'], description: 'Ett stenkapell ovanför byn.' }),
    place(D.square, SIDE, 'Greywaters torg', { type: 'village' }),
    place(uuid(51), SIDE, 'Sunken Vault', { status: 'undiscovered', discovered: false }),
  ]
  seed.npcs = [
    person(D.hester, SIDE, 'Hester Vale', { disposition: 'friendly', occupation: 'Arkivarie', location_id: D.chapel, portrait_url: PORTRAITS.dnd, description: 'Hon vakar över byns gamla ritningar.', notes: 'Gammal text på kortet.' }),
    person(D.alden, SIDE, 'Alden Moss', { occupation: 'Klockare' }),
  ]
  seed.npc_interaction_logs = [
    { id: uuid(70), campaign_id: SIDE, npc_id: D.hester, session_id: uuid(17), location_id: D.chapel, interaction_type: 'conversation', summary: 'Hester visade ritningen över kammaren.', sentiment: 'positive', created_at: daysAgo(3, 1) },
    { id: uuid(71), campaign_id: SIDE, npc_id: D.hester, session_id: uuid(16), location_id: D.square, interaction_type: 'conversation', summary: 'Ni möttes på torget.', sentiment: null, created_at: daysAgo(6, 1) },
    { id: uuid(72), campaign_id: SIDE, npc_id: D.alden, session_id: uuid(17), location_id: D.chapel, interaction_type: 'conversation', summary: 'Alden hörde gråt ur väggen.', sentiment: null, created_at: daysAgo(3, 1) },
  ]
  seed.quests = [
    { id: D.quest, campaign_id: SIDE, title: 'Den runda kammaren', status: 'active', priority: 'main', description: 'Något finns under altaret.', source_npc_id: D.hester, target_location_id: D.chapel, updates: [], created_at: daysAgo(5) },
    { id: D.goal, campaign_id: SIDE, title: 'Hitta min bror', status: 'active', priority: 'personal', description: null, source_npc_id: null, target_location_id: null, updates: [], created_at: daysAgo(5) },
  ]
  seed.journal_entries = [
    entry(301, SIDE, { comment: 'Vem har nyckeln till källaren?', pinned: true, created_at: daysAgo(3) }),
    // Older notes only say where they were written.
    entry(302, SIDE, { comment: 'Alden hörde också gråten.', location_id: D.chapel, npc_ids: [D.alden], created_at: daysAgo(1) }),
    entry(303, SIDE, { comment: 'Hester ljuger om kammaren.', kind: 'theory', certainty: 'theory', npc_ids: [D.hester], created_at: daysAgo(2) }),
  ]
  // A scene in progress.
  seed.sessions.push({ id: uuid(18), campaign_id: SIDE, title: null, summary: null, recap: null, started_at: daysAgo(0, -1), ended_at: null, created_at: daysAgo(0, -1) })
  seed.messages.push({ id: uuid(88), campaign_id: SIDE, session_id: uuid(18), role: 'assistant', content: 'Hester Vale vecklar ut **ritningen**. Under altaret finns en rund kammare.\n\n*Vad gör du?*', created_at: daysAgo(0) })
  return seed
}

export function journal(): Tables {
  const seed = bothGames()
  Object.assign(seed.campaigns[1], { name: 'The Quiet Hours', current_location_id: L.deck, world_day: 1, world_hour: 9 })
  seed.world_locations.push(
    place(L.deck, LS, 'Tarrants undre däck', { image_url: '/games/last-standing/sparvagn-960.webp', parent_id: L.pier }),
    place(L.pier, LS, 'Pier 57', { type: 'region', image_url: '/games/last-standing/terminal-960.webp', connected_locations: [L.front] }),
    place(L.front, LS, 'Elliott Bay Waterfront', { status: 'known', type: 'region' }),
  )
  seed.npcs.push(
    person(L.man, LS, 'Mannen i kedjor', { location_id: L.pier, portrait_url: PORTRAITS.ls, description: 'Han säger att han blev biten förra våren.' }),
    person(L.reyes, LS, 'Captain Reyes', { occupation: 'Kapten' }),
  )
  seed.sessions.push({ id: L.session, campaign_id: LS, title: null, summary: null, recap: null, started_at: daysAgo(0, -2), ended_at: null, created_at: daysAgo(0, -2) })
  seed.messages.push({ id: L.talk, campaign_id: LS, session_id: L.session, role: 'assistant', content: 'Längst in sitter mannen i kedjor lutad mot skottet. Han säger att han hörde ett gräl i natt. Mannen ser upp.\n\n*Vad gör du?*', created_at: daysAgo(0, -1) })
  seed.npc_interaction_logs.push(
    { id: uuid(570), campaign_id: LS, npc_id: L.man, session_id: L.session, location_id: L.pier, interaction_type: 'conversation', summary: 'Han berättar vad han hörde i natt om du låser upp fotbojan.', sentiment: null, created_at: daysAgo(0, -1) },
    { id: uuid(571), campaign_id: LS, npc_id: L.man, session_id: L.session, location_id: L.deck, interaction_type: 'conversation', summary: 'Du hittade honom fastkedjad.', sentiment: null, created_at: daysAgo(0, -2) },
  )
  seed.journal_entries = [
    entry(601, LS, { comment: 'Vem har nyckeln till fotbojan?', pinned: true, location_ids: [L.deck] }),
    entry(602, LS, { comment: 'Reyes vill veta var besättningen är.', location_ids: [L.pier], npc_ids: [L.reyes] }),
  ]
  return seed
}

export const area = (page: Page, name: RegExp | string) => page.getByRole('navigation', { name: 'Spelets områden' }).getByRole('button', { name })
/** The part of the side panel that is on screen. */
export const inside = (page: Page) => page.getByRole('tabpanel')
export const heading = (page: Page, name: string) => inside(page).getByRole('heading', { level: 2, name, exact: true })
export const goBack = (page: Page) => inside(page).getByRole('button', { name: /^Tillbaka till/ })
export const quick = (page: Page) => inside(page).getByRole('region', { name: 'Snabbanteckning' })
export const searchField = (page: Page) => page.getByRole('combobox', { name: 'Sök i kampanjen' })
/** Opens a part of the panel, unless it was left open. */
export async function unfold(page: Page, name: string) {
  const button = inside(page).getByRole('heading', { level: 3 }).getByRole('button', { name: new RegExp(`^${name}`) })
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click()
}
