import { LAST_STANDING } from '../../src/games/last-standing/info'
import { AMMO, CLASSES, DIFFICULTIES, ENEMY, GEAR_INFO, GUN, LOOT_THEMES, MATERIAL_NAMES, MATERIALS, MELEE_BY_ID, SKILLS, THROWABLE_NAMES, THROWABLES, WOUNDS } from '../../src/games/last-standing/data'
import { gmBoost, gmCheck, gmEncounter, gmEvent, gmFound, gmOffer, gmZone, passTurn, perform, resolveRoll, rollFor, type Action, type Step } from '../../src/games/last-standing/engine'
import { createSurvivor, gunStats, maxHealth, packLines, RuleError, type CreationInput, type Offer, type Stuff, type Survivor } from '../../src/games/last-standing/state'
import { survivorChanges } from '../../src/games/last-standing/changes'
import { motifFor } from '../../src/games/last-standing/motifs'
import { actionLabel, canLeave, publicPending, publicSurvivor, type GameView, type LogEntry, type Pending } from '../../src/games/last-standing/view'
import type { Bilingual } from '../../src/games/types'
import type { Campaign } from '../../src/types/database'
import { lastStandingCampaign, lastStandingInstructions } from '../prompts/gm-last-standing'
import type { StoryLanguage } from '../prompts/shared'
import type { GameRow } from '../services/game-state'
import { object, oneOf, whole, words } from '../lib/read'
import type { ReplyResult, ServerEngine, ServerGame } from './types'

const KEEP_LOG = 30
/** Acts the model may pass on from the player's own words. */
const PASSED_ON = new Set<Action['type']>(['scavenge', 'sneak', 'stealthKill', 'hide', 'distract', 'attack', 'move', 'throw', 'reload', 'escape', 'useKit', 'findThrowable'])

const parts = (row: GameRow) => ({ s: row.data as Survivor, pending: row.pending as Pending | null, log: row.log as LogEntry[] })
const rulesOf = (campaign: Campaign) => campaign.game_settings?.rules ?? []
const pick = (language: StoryLanguage, text: Bilingual) => text[language === 'sv' ? 0 : 1]

// ── Reading what the model wrote ───────────────────────────
function stuff(v: unknown): Stuff {
  const raw = object(v) ?? {}
  const amounts = <K extends string>(source: unknown, keys: readonly K[], max: number) => {
    const from = object(source) ?? {}
    return Object.fromEntries(keys.flatMap((k) => (whole(from[k], 0, max, 0) ? [[k, whole(from[k], 0, max, 0)]] : []))) as Partial<Record<K, number>>
  }
  const items = Array.isArray(raw.items) ? raw.items.map((x) => words(x, 80)).filter(Boolean).slice(0, 3) : []
  const ammo = amounts(raw.ammo, AMMO, 10)
  const materials = amounts(raw.materials, MATERIALS, 3)
  return {
    ...amounts(raw, ['parts', 'pills'], 50), ...amounts(raw, ['kits', 'medicine'], 2),
    ...(Object.keys(ammo).length && { ammo }), ...(Object.keys(materials).length && { materials }), ...(items.length && { items }),
  }
}

// ── The engine behind the API ──────────────────────────────
const entry = (id: string, title: Bilingual, step: Step, before: Survivor): LogEntry => {
  const changes = survivorChanges(before, step.state)
  // A failed roll that may be rolled again has not happened yet.
  const part = !!step.roll && !step.rerolls?.length
  return { id, title, facts: step.facts, ...(step.outcome && { outcome: step.outcome }), ...(changes.length > 0 && { changes }), narrate: step.narrate, told: !step.narrate && !part, ...(part && { part }) }
}
const wait = (id: string, step: Step): Pending | null => (step.roll ? { id, kind: 'roll', roll: step.roll, ...(step.rerolls?.length && { rerolls: step.rerolls }) } : null)
/** What the next reply tells. The first steps wait until the last roll has settled how it went. */
const toTell = (log: LogEntry[]) => {
  const settled = log.findLastIndex((x) => x.narrate && !x.told)
  return log.filter((x, i) => !x.told && (!x.part || i < settled))
}
const keep = (log: LogEntry[]) => log.slice(-KEEP_LOG)

const engine: ServerEngine = {
  create(input, rules) {
    const raw = object(input) ?? {}
    const survivor = createSurvivor({ ...raw, journal: object(raw.journal) ?? {}, bio: object(raw.bio) ?? {}, weapons: object(raw.weapons) ?? {} } as unknown as CreationInput, rules)
    return { data: survivor, name: survivor.journal.name!, role: CLASSES.find((c) => c.id === survivor.classId)!.label[1] }
  },

  view(campaign, row): GameView {
    const { s, pending, log } = parts(row)
    return {
      systemId: row.system_id, rulesetVersion: row.ruleset_version, rules: rulesOf(campaign), version: row.version,
      survivor: publicSurvivor(s), pending: publicPending(pending, s), log: log.filter((e) => e.facts.length > 0 || e.narrate || e.part), untold: log.some((e) => e.narrate && !e.told),
    }
  },

  act(campaign, row, id, input) {
    const { s, pending, log } = parts(row)
    const action = object(input) as unknown as Action | null
    if (!action || typeof action.type !== 'string') throw new RuleError('Okänd handling.', 'Unknown action.')
    if (pending?.kind === 'roll' && action.type !== 'journal') throw new RuleError('Slå färdigt det väntande slaget först.', 'Finish the waiting roll first.')
    const step = perform(s, action, rulesOf(campaign))
    // Writing in the journal or packing a thing leaves everything else as it is.
    const next = action.type === 'journal' || action.type === 'add' ? pending : wait(id, step)
    return { data: step.state, pending: next, log: keep([...log, entry(id, actionLabel(action, s), step, s)]) }
  },

  roll(campaign, row, id, input) {
    const { s, pending, log } = parts(row)
    if (pending?.kind !== 'roll') throw new RuleError('Inget slag väntar.', 'No roll is waiting.')
    if (input.rollId !== undefined && input.rollId !== pending.id) throw new RuleError('Det slaget är redan avgjort.', 'That roll is already settled.')
    const decision = input.decision as 'keep' | 'resilience' | 'fury' | 'precision' | undefined
    const own = Array.isArray(input.naturals) ? input.naturals.map(Number) : undefined
    const choice = input.choice === 'double' || input.choice === 'max' ? input.choice : undefined
    const step = resolveRoll(s, pending.roll, {
      // With maximum damage there is nothing to roll.
      naturals: decision || (pending.roll.critChoice && choice === 'max') ? undefined : own ?? rollFor(pending.roll), own: own !== undefined,
      choice, inspiration: input.inspiration === true, decision,
    }, rulesOf(campaign))
    return { data: step.state, pending: wait(id, step), log: keep([...log, entry(id, pending.roll.title, step, s)]) }
  },

  characterName: (row) => (row.data as Survivor).journal.name ?? '',

  leave(row) {
    const { pending } = parts(row)
    if (pending && !canLeave(pending)) throw new RuleError('Det här slaget måste avgöras.', 'This roll has to be settled.')
    return { data: row.data, pending: null, log: row.log }
  },

  state(_campaign, row) {
    const { s, pending } = parts(row)
    const list = (entries: (string | false | 0 | null | undefined)[]) => entries.filter(Boolean).join(', ')
    const gun = s.guns.find((g) => g.uid === s.active)
    const melee = s.melee.find((m) => m.uid === s.active)
    const e = s.encounter
    return [
      '[GAME STATE: final, calculated by the app]',
      s.dead ? 'The survivor is DEAD. Tell the ending with respect. Propose nothing.' : `Health: ${s.health} of ${maxHealth(s)}`,
      s.wounds.length > 0 && `Wounds: ${s.wounds.map((w) => WOUNDS[w]?.name[1] ?? w).join(', ')}`,
      s.infection && `INFECTED: stage ${s.infection.tier} of 3, ${s.infection.place[1]}, since day ${s.infection.day}`,
      s.trauma > 0 && `Trauma: stage ${s.trauma} of 3`,
      `In hand: ${gun ? `${GUN.get(gun.id)!.name}, ${gun.loaded} of ${gunStats(gun).capacity} loaded, ${s.ammo[GUN.get(gun.id)!.ammo]} in reserve` : melee ? MELEE_BY_ID.get(melee.id)!.name : 'nothing'}`,
      `Also carries: ${list([
        ...s.guns.filter((g) => g !== gun).map((g) => GUN.get(g.id)!.name), ...s.melee.filter((m) => m !== melee).map((m) => MELEE_BY_ID.get(m.id)!.name),
        ...s.gear.map((g) => `${GEAR_INFO[g].name[1]}${s.worn.includes(g) ? ' (in use)' : ''}`), s.kits && `${s.kits} first aid`, s.medicine && `${s.medicine} medicine`, s.shivs && `${s.shivs} shiv`, s.bottleBrick,
        ...THROWABLES.filter((t) => s.throwables[t]).map((t) => `${s.throwables[t]} ${THROWABLE_NAMES[t][1]}`), ...MATERIALS.filter((m) => s.materials[m]).map((m) => `${s.materials[m]} ${MATERIAL_NAMES[m][1]}`),
        `${s.parts} parts`, `${s.pills} pills`, ...s.pack,
      ])}`,
      packLines(s) >= 20 && 'The backpack is almost full.',
      s.zone ? `Area: ${list([s.zone.name, s.zone.dark && 'dark', s.zone.spores && 'spores in the air', s.zone.safe && 'safe', s.zone.attempts != null && `${s.zone.attempts} searches left`])}` : 'Area: not decided yet. Add a zone.',
      s.bodies.length > 0 && `Can be searched: ${s.bodies.map((b) => ENEMY.get(b.type)?.name ?? b.type).join(', ')}`,
      s.offer && `Offer waiting for an answer: from ${s.offer.from}`,
      e && `Encounter: ${e.awareness}, round ${e.round}. ${e.enemies.filter((x) => x.health > 0).map((x) => `${x.name} [${x.uid}] ${x.distance}, ${x.health}/${x.maxHealth}${x.stunned ? ', stunned' : ''}`).join('; ')}`,
      pending && (pending.kind === 'roll' ? `Waiting for the player's roll: ${pending.roll.title[1]}. Do not decide it.` : `Waiting for the player to confirm: ${actionLabel(pending.action, s)[1]}`),
      '[END GAME STATE]',
    ].filter(Boolean).join('\n')
  },

  resolved(row, language) {
    const open = toTell(parts(row).log)
    if (open.length === 0) return ''
    const lines = open.flatMap((x) => [
      `${pick(language, x.title)}${x.outcome?.success == null ? '' : x.outcome.success ? ': it works' : ': it does not work'}${x.outcome?.crit === 'success' ? ', brilliantly' : x.outcome?.crit === 'failure' ? ', badly' : ''}`,
      ...x.facts.map((f) => `- ${pick(language, f.text)}`),
    ])
    return ['[RESOLVED ACTION: tell this and nothing else as the outcome]', ...lines, '[END RESOLVED ACTION]'].join('\n')
  },

  untold: (row) => toTell(parts(row).log),

  changes: (before, after) => survivorChanges(before.data as Survivor, after.data as Survivor),

  afterReply(campaign, row, proposal, told, locationType): ReplyResult {
    const before = parts(row)
    const rules = rulesOf(campaign)
    const notes: ReplyResult['notes'] = []
    let { s, pending } = before
    const log = before.log.map((x) => (told.includes(x.id) ? { ...x, told: true } : x))
    const id = crypto.randomUUID()
    const attempt = (run: () => void) => {
      try { run() } catch (err) {
        if (!(err instanceof RuleError)) throw err
        notes.push({ text: err.text, page: err.page })
      }
    }
    const take = (title: Bilingual, step: Step) => {
      const from = s
      s = step.state
      pending = wait(id, step) ?? pending
      // The model has just written this scene, so only later results wait to be told.
      if (step.facts.length > 0) log.push({ ...entry(id, title, step, from), told: true })
    }

    if (proposal && !s.dead) {
      // Things picked up in the text. What the app already handed out in the
      // result told by this reply is not added once more.
      const handedOut = new Set(before.log.filter((x) => told.includes(x.id)).flatMap((x) => x.changes?.map((c) => c.key) ?? []))
      for (const x of (Array.isArray(proposal.found) ? proposal.found : []).slice(0, 5)) {
        const item = words(typeof x === 'string' ? x : object(x)?.item, 80)
        if (item) attempt(() => {
          const step = gmFound(s, item, whole(object(x)?.count, 1, 20, 1), rules)
          if (!survivorChanges(s, step.state).some((c) => handedOut.has(c.key))) take(['Upplockat', 'Picked up'], step)
        })
      }
      const zone = object(proposal.zone)
      if (zone && words(zone.name, 80)) {
        s = gmZone(s, {
          name: words(zone.name, 80), loot: oneOf(zone.loot, DIFFICULTIES, 'normal'), theme: oneOf(zone.theme, LOOT_THEMES, 'general'), attempts: whole(zone.attempts, 0, 5, 1),
          dark: zone.dark === true, spores: zone.spores === true, safe: zone.safe === true,
        }, rules)
      }
      // A waiting roll is never replaced. Otherwise the first valid proposal counts.
      const [encounter, action, check, boost, offer] = ['encounter', 'action', 'check', 'boost', 'offer'].map((k) => object(proposal[k]))
      const free = pending?.kind !== 'roll'
      if (free) pending = null
      if (!free) { /* keep the roll */ }
      else if (encounter) attempt(() => {
        const enemies = (Array.isArray(encounter.enemies) ? encounter.enemies : []).flatMap((x) => {
          const e = object(x)
          return e && ENEMY.has(String(e.type)) ? [{ type: String(e.type), count: whole(e.count, 1, 6, 1) }] : []
        })
        if (enemies.length === 0 || s.encounter) return
        take(['Konfrontation', 'Encounter'], gmEncounter(s, {
          enemies, awareness: oneOf(encounter.awareness, ['undetected', 'alert', 'detected'], 'alert'), distance: oneOf(encounter.distance, ['near', 'far'], 'far'),
          initiator: oneOf(encounter.initiator, ['player', 'enemy'], 'player'), cover: whole(encounter.cover, 0, 3, 1) as 0 | 1 | 2 | 3, cluster: whole(encounter.cluster, 0, 3, 0),
        }, rules))
      })
      else if (action && PASSED_ON.has(action.type as Action['type'])) attempt(() => {
        // Tried on a copy, to hear at once if the rules say no. The player decides whether it happens.
        perform(s, action as unknown as Action, rules)
        pending = { id, kind: 'action', action: action as unknown as Action }
      })
      else if (check && SKILLS.includes(check.skill as never) && s.encounter?.awareness !== 'detected') attempt(() => take(['Prövning', 'Check'], gmCheck(s, {
        skill: check.skill as (typeof SKILLS)[number], difficulty: oneOf(check.difficulty, DIFFICULTIES, 'normal'), reason: words(check.reason, 200),
        edge: whole(check.edge, -1, 1, 0), stealth: check.stealth === true, fleeing: check.fleeing === true,
      }, rules)))
      else if (boost && !s.encounter) attempt(() => take(['Nå högre', 'Reach higher'], gmBoost(s, { difficulty: oneOf(boost.difficulty, DIFFICULTIES, 'normal'), lift: boost.lift === true, ally: boost.ally === true, ...(typeof boost.partner === 'number' && { partner: boost.partner }) }, rules)))
      else if (offer && words(offer.from, 60)) {
        const deal: Offer = { from: words(offer.from, 60), gives: stuff(offer.gives), costs: stuff(offer.costs) }
        if (Object.keys(deal.gives).length > 0) s = gmOffer(s, deal)
      } else if (proposal.event === 'trauma' || proposal.event === 'shelter') {
        attempt(() => take(['Händelse', 'Event'], gmEvent(s, proposal.event as 'trauma' | 'shelter', rules)))
      }
    }

    if (!s.dead) {
      const passed = passTurn(s, campaign.world_day ?? 1)
      s = passed.state
      // Told in the next reply. Does not ask for a story of its own.
      if (passed.facts.length > 0) log.push({ id: crypto.randomUUID(), title: ['Tiden går', 'Time passes'], facts: passed.facts, narrate: false, told: false })
    }
    return { row: { data: s, pending, log: keep(log) }, notes, ...(locationType && { motif: motifFor(locationType, s.zone?.safe === true) }) }
  },
}

export const lastStanding: ServerGame = {
  info: LAST_STANDING,
  narrator: 'GM',
  hero: 'a survivor twenty years after the outbreak',
  images: {
    portrait: 'Portrait of a survivor in a ruined modern world', portraitStyle: 'realistic painted illustration, weathered clothes, muted greens and rust, overcast daylight.',
    place: 'Abandoned place in a world reclaimed by nature', placeStyle: 'realistic painted concept art, overgrown ruins, muted greens and rust, soft overcast light.',
  },
  instructions: lastStandingInstructions,
  campaign: (campaign, character) => lastStandingCampaign(campaign, character as unknown as Survivor | null, LAST_STANDING.terms.defaultSetting),
  fields: ['timeAdvance', 'memoryUpdate', 'npcMet', 'npcInteraction', 'questUpdate', 'locationUpdate', 'storyThreads'],
  chaos: false,
  excerptTitle: ['[RULE EXCERPTS: from the books the player has added. Use them for facts and rules questions. Never quote at length.]', '[END RULE EXCERPTS]'],
  engine,
}
