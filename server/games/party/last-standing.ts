import { BIO, CLASSES, DIFFICULTIES, GUN, MELEE_BY_ID, MORALITY, SKILL_NAMES, SKILLS, WOUNDS } from '../../../src/games/last-standing/data'
import { able, boostWith, createFellow, fellowAct, fellowItems, harmFellow, settleFellows, type Fellow, type FellowAction, type Outcome, type Scene, type Secret } from '../../../src/games/last-standing/fellow'
import { gunStats, maxHealth, packLines, type Survivor } from '../../../src/games/last-standing/state'
import { KNOWN } from '../../../src/games/last-standing/things'
import type { Pending } from '../../../src/games/last-standing/view'
import { isHere } from '../../../src/games/party/membership'
import type { SurvivorCard } from '../../../src/games/party/types'
import { RuleError } from '../../../src/games/rule-error'
import { parseDice } from '../../../src/games/dnd/companion'
import { diceText, list, object, oneOf, whole, words } from '../../lib/read'
import { unchanged, type Act, type Applied, type Context, type PartyData, type PartyEngine } from './types'

const player = (ctx: Context) => ctx.game!.data as Survivor
const pending = (ctx: Context) => ctx.game!.pending as Pending | null

function sceneOf(data: PartyData, ctx: Context): Scene {
  const here = Object.keys(data.profiles).filter((id) => isHere(data.members[id]))
  return {
    player: player(ctx), roll: null, rules: ctx.campaign.game_settings?.rules ?? [], now: ctx.now,
    fellows: Object.fromEntries(here.map((id) => [id, data.profiles[id].profile as Fellow])),
    secrets: data.secrets as Record<string, Secret>,
  }
}
/** The next scene, written back where each part is kept. */
function saved(data: PartyData, ctx: Context, before: Scene, after: Scene): Pick<Applied, 'data' | 'game'> {
  const profiles = { ...data.profiles }
  for (const [id, f] of Object.entries(after.fellows)) profiles[id] = { ...profiles[id], profile: f }
  const touched = after.roll || JSON.stringify(before.player) !== JSON.stringify(after.player)
  return {
    data: { ...data, profiles, secrets: after.secrets as PartyData['secrets'] },
    game: touched ? { data: after.player, log: ctx.game!.log, pending: after.roll ? { id: crypto.randomUUID(), kind: 'roll', roll: after.roll } satisfies Pending : ctx.game!.pending } : null,
  }
}
/** Someone who waits elsewhere is bitten too: their time runs out as well. */
function withAbsent(data: PartyData, scene: Scene): Scene {
  const due = Object.keys(scene.secrets).filter((id) => scene.secrets[id].bite && !scene.fellows[id] && data.profiles[id])
  return due.length ? { ...scene, fellows: { ...scene.fellows, ...Object.fromEntries(due.map((id) => [id, data.profiles[id].profile as Fellow])) } } : scene
}

function action({ do: what, target, raw }: Act): FellowAction | null {
  switch (what) {
    case 'attack': return { type: 'attack', target }
    case 'reload': return { type: 'reload' }
    case 'move': return { type: 'move', to: oneOf(raw.to, ['cover', 'away', 'engage'], 'cover'), ...(target && { target }) }
    case 'treat': return { type: 'treat', target, kit: oneOf<'own' | 'theirs'>(raw.kit, ['own', 'theirs'], 'own') }
    case 'medicine': return { type: 'medicine', target }
    case 'check': return SKILLS.includes(raw.skill as never) ? { type: 'check', skill: raw.skill as (typeof SKILLS)[number], difficulty: oneOf(raw.difficulty, DIFFICULTIES, 'normal'), reason: words(raw.reason, 200) } : null
    case 'search': return { type: 'search' }
    case 'sneak': return { type: 'sneak' }
    case 'give': return { type: 'give', target, item: words(raw.item, 80), count: whole(raw.count, 1, 50, 1) }
    case 'examine': return { type: 'examine', target }
    default: return null
  }
}

export const lastStandingParty: PartyEngine = {
  rules: 'last-standing-d10',
  waits: (ctx) => pending(ctx)?.kind === 'roll',

  profile(raw, npc, ctx) {
    const bio = object(raw.bio) ?? {}
    const known = object(raw.known) ?? {}
    const skills = object(known.skills) ?? {}
    const rules = ctx.campaign.game_settings?.rules ?? []
    const max = known.maxHealth == null ? undefined : whole(known.maxHealth, 1, 100, 25)
    return createFellow({
      name: npc.name,
      creation: {
        journal: { name: npc.name }, tier: 'novice', classId: oneOf(raw.class, CLASSES.map((c) => c.id), CLASSES[0].id),
        bio: Object.fromEntries(BIO.map((q) => [q.id, oneOf(bio[q.id], q.options.map((o) => o.id), q.options[0].id)])),
        ...(rules.includes('morality') && { morality: oneOf(raw.morality, MORALITY.map((m) => m.id), MORALITY[0].id) }),
      },
      known: {
        ...(max !== undefined && { maxHealth: max }), ...(known.health != null && { health: whole(known.health, 0, max ?? 25, max ?? 25) }),
        skills: Object.fromEntries(SKILLS.flatMap((id) => {
          const s = object(skills[id])
          return s ? [[id, { modifier: whole(s.modifier, -3, 6, 0), die: Number(s.die) === 12 ? 12 as const : 10 as const }]] : []
        })),
        gear: list(raw.gear, 12).flatMap((x) => {
          const g = object(x)
          return g && words(g.item, 80) ? [{ item: words(g.item, 80), count: whole(g.count, 1, 30, 1), loaded: whole(g.loaded, 0, 30, 0) }] : []
        }),
      },
    }, rules)
  },
  profileGuide: (ctx) => `{ "class": one of ${CLASSES.map((c) => c.id).join(', ')},
  "bio": { ${BIO.map((q) => `"${q.id}": one of ${q.options.map((o) => o.id).join(', ')}`).join('; ')} },
  ${(ctx.campaign.game_settings?.rules ?? []).includes('morality') ? `"morality": one of ${MORALITY.map((m) => m.id).join(', ')},\n  ` : ''}"known": { "health": 25, "maxHealth": 25, "skills": { "medicine": { "modifier": 1, "die": 10 } } },
  "gear": [{ "item": "Pistol", "count": 1, "loaded": 3 }, { "item": "9mm", "count": 4 }] }
- "known": only numbers the story has already established. Otherwise leave it out. An enemy's Hit or Dodge difficulty is never a skill.
- "gear": only what the person has been seen carrying in the story. Nobody gets anything for joining. Names: ${KNOWN.map((k) => k.name[1]).join(', ')}.`,

  card(profile): SurvivorCard {
    const f = profile as Fellow
    const s = f.body
    return {
      rules: 'last-standing-d10', health: { current: s.health, max: f.maxHealth }, down: s.health <= 0 && !s.dead, classId: s.classId,
      skills: SKILLS.map((id) => ({ id, name: SKILL_NAMES[id], value: `1D${f.skills[id].die} ${f.skills[id].modifier < 0 ? '−' : '+'} ${Math.abs(f.skills[id].modifier)}` })),
      wounds: s.wounds.map((w) => WOUNDS[w]?.name ?? [w, w]),
      infection: s.infection ? [`Infekterad, ${s.infection.place[0]}`, `Infected, ${s.infection.place[1]}`] : null,
      weapons: [
        ...s.guns.map((g) => ({ name: GUN.get(g.id)!.name, loaded: g.loaded, capacity: gunStats(g).capacity, ammo: GUN.get(g.id)!.ammo as string, reserve: s.ammo[GUN.get(g.id)!.ammo], inHand: s.active === g.uid })),
        ...s.melee.map((m) => ({ name: MELEE_BY_ID.get(m.id)!.name, loaded: null, capacity: null, ammo: null, reserve: null, inHand: s.active === m.uid })),
      ],
      items: fellowItems(f), packLines: packLines(s),
    }
  },
  needsCare: (profile) => { const { body } = profile as Fellow; return !body.dead && body.health <= 0 },
  dead: (profile) => (profile as Fellow).body.dead,
  // The book knows no way back.
  revive() { throw new RuleError('I Last Standing kommer ingen tillbaka från döden.', 'In Last Standing nobody comes back from the dead.', 86) },
  player: (ctx) => { const s = player(ctx); return { name: s.journal.name ?? ctx.campaign.character_name ?? '', health: { current: s.health, max: maxHealth(s) }, ac: null } },
  initiative: () => null,

  acts: ['attack', 'reload', 'move', 'treat', 'medicine', 'check', 'search', 'sneak', 'give', 'examine', 'harm'],
  guide: `Acts:
- { "who": ref, "do": "attack", "target": enemy id }: with the weapon in hand. "reload" when it is empty.
- { "who": ref, "do": "move", "to": "cover|away|engage", "target": enemy id }: before the action of the round. In a fight each person has one move and one action.
- { "who": ref, "do": "treat", "target": ref or "player", "kit": "own|theirs" }: one first aid kit. "medicine" uses the item medicine.
- { "who": ref, "do": "check", "skill": "${SKILLS.join('|')}", "difficulty": "${DIFFICULTIES.join('|')}", "reason": "..." }: only when failing would matter. Instinct to keep watch, maintenance to repair, survival to find the way.
- { "who": ref, "do": "search" }: uses one of the searches the place has left. "sneak": past the enemies that are near, once.
- { "who": ref, "do": "give", "target": ref or "player", "item": "9mm", "count": 2 }. "examine" with a target: looks someone over for injuries.
- "who" may be "player" for treat, medicine, give and examine, when the player said they do that to or for a companion.
- { "who": "world", "do": "harm", "target": ref, "dice": "1d6", "reason": "..." }: a fall, a fire. Never an attack: the app decides when enemies attack companions.
There is no armor class, no d20 check, no spell and no death save in this game.`,

  describe(data, ctx, id) {
    const f = data.profiles[id].profile as Fellow
    const c = this.card(f, data, id) as SurvivorCard
    const s = f.body
    const spent = f.spent && player(ctx).encounter?.id === f.spent.encounter && f.spent.round === player(ctx).encounter?.round ? f.spent : null
    return [
      s.dead ? 'DEAD' : c.down ? 'DOWN at 0 health, cannot act until treated' : `health ${s.health} of ${f.maxHealth}`, f.out && 'knocked out',
      c.wounds.length > 0 && `wounds: ${c.wounds.map((w) => w[1]).join(', ')}`, c.infection?.[1],
      `skills: ${SKILLS.map((k, i) => `${k} ${c.skills[i].value}`).join(', ')}`,
      `weapons: ${c.weapons.map((w) => `${w.name}${w.loaded == null ? '' : ` ${w.loaded}/${w.capacity} loaded, ${w.reserve} in reserve`}${w.inHand ? ' (in hand)' : ''}`).join(', ') || 'none'}`,
      `carries: ${c.items.map((i) => `${i.count} ${i.name[1]}`).join(', ') || 'nothing'}`, spent?.action && 'has acted this round',
    ].filter(Boolean).join('. ')
  },
  scene(_data, ctx) {
    const s = player(ctx)
    const e = s.encounter
    return [
      `Player: health ${s.health} of ${maxHealth(s)}${s.kits ? `, ${s.kits} first aid kit` : ''}`, s.zone && `Area: ${s.zone.name}, ${s.zone.attempts ?? 'any number of'} searches left`,
      e && `Encounter: ${e.awareness}, round ${e.round}. ${e.enemies.filter((x) => x.health > 0).map((x) => `${x.name} [${x.uid}] ${x.distance}`).join('; ')}`,
    ].filter(Boolean).join('\n')
  },

  run(data, ctx, plan) {
    const refused: string[] = []
    const events: Applied['events'] = []
    const before = sceneOf(data, ctx)
    let sc = before
    const attempt = (who: string, what: () => Outcome) => {
      try { const out = what(); sc = out.scene; events.push(...out.events) } catch (err) {
        if (!(err instanceof RuleError)) throw err
        refused.push(`${sc.fellows[who]?.name ?? 'The player'}: ${err.text[1]}`)
      }
    }
    for (const act of plan.acts) {
      // A roll the player must make comes first.
      if (sc.roll) break
      if (act.do === 'harm') {
        const dice = diceText(act.raw.dice)
        const why = words(act.raw.reason, 120) || 'Harm'
        if (act.who === 'world' && dice && sc.fellows[act.target]) attempt(act.target, () => harmFellow(sc, act.target, parseDice(dice).reduce((a, d) => a + ctx.rng(d), 0), [why, why], ctx.rng))
        continue
      }
      const chosen = action(act)
      if (chosen && act.who !== 'world') attempt(act.who, () => fellowAct(sc, act.who, chosen, ctx.rng))
    }
    return { ...unchanged(data), ...saved(data, ctx, before, sc), events, refused }
  },
  settle(data, ctx) {
    const before = withAbsent(data, sceneOf(data, ctx))
    if (Object.keys(before.fellows).length === 0) return unchanged(data)
    const out = settleFellows(before, ctx.rng)
    return { ...unchanged(data), ...saved(data, ctx, before, out.scene), events: out.events }
  },
  reported: unchanged,
  canAct: (profile) => able(profile as Fellow),
  boost(data, ctx, id, partner) {
    const before = sceneOf(data, ctx)
    const out = boostWith(before, id, partner, ctx.rng)
    return { ...unchanged(data), ...saved(data, ctx, before, out.scene), events: out.events, total: out.total }
  },
}
