import {
  ABILITIES, able, addItem, amount, HEALING, companionAct, endFight, foeAttack, harm, influence, look, modifier, parseDice, passTime, rest, SKILLS, skillId, stabilizeBy, startFight, startTurn,
  type Adventurer, type DndAction, type Edge, type Outcome, type Scene, type Spell,
} from '../../../src/games/dnd/companion'
import { isHere } from '../../../src/games/party/membership'
import type { AdventurerCard } from '../../../src/games/party/types'
import { RuleError } from '../../../src/games/rule-error'
import { enemyId } from '../../../src/lib/enemy-id'
import { diceText, list, object, oneOf, texts, whole, words, type Raw } from '../../lib/read'
import { unchanged, type Act, type Applied, type Context, type Happening, type PartyData, type PartyEngine } from './types'

interface Strike { name: string; bonus: number; dice: string; flat: number; damageType: string }
interface Memory {
  fight: Scene['fight']; helps: Scene['helps']; refused: Scene['refused']
  /** The player's health in this fight. Outside one, the sheet has it. */
  playerHp: number | null
  /** An enemy's attacks, fixed the first time they are used. */
  strikes: Record<string, Strike[]>
  lastLongRest: number | null; day: number | null
}
const memory = (data: PartyData): Memory => ({ fight: null, helps: [], refused: {}, playerHp: null, strikes: {}, lastLongRest: null, day: null, ...data.rules as Partial<Memory> })

const number = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const sheetHp = (ctx: Context) => object(ctx.sheet?.hp)
const health = (ctx: Context, m: Memory) => {
  const max = number(sheetHp(ctx)?.max) ?? ctx.campaign.max_hp
  const current = m.playerHp ?? number(sheetHp(ctx)?.current) ?? ctx.campaign.current_hp
  return max == null || current == null ? null : { current: Math.max(0, Math.min(max, current)), max }
}
const sheetSkill = (ctx: Context, skill: string) => {
  const found = Object.entries(object(ctx.sheet?.skills) ?? {}).find(([name]) => name.toLowerCase() === skill.toLowerCase())
  return number(found?.[1]) ?? modifier(number(object(ctx.sheet?.stats)?.[SKILLS[skill].ability.toUpperCase()]) ?? 10)
}

function sceneOf(data: PartyData, ctx: Context): Scene {
  const m = memory(data)
  const hp = health(ctx, m)
  return {
    player: { name: ctx.campaign.character_name || 'Player', hp: hp?.current ?? 0, maxHp: hp?.max ?? 0 },
    people: Object.fromEntries(Object.keys(data.profiles).filter((id) => isHere(data.members[id])).map((id) => [id, data.profiles[id].profile as Adventurer])),
    fight: m.fight, helps: m.helps, refused: m.refused, now: ctx.now,
  }
}
/** Numbers the player has not learned are taken out of what they read. */
function readable(event: Happening, people: Record<string, Adventurer>): Happening {
  const hidden = [event.actor, event.target].map((id) => (id ? people[id] : null)).filter((p): p is Adventurer => !!p && !p.known)
  if (hidden.length === 0) return event
  const target = event.target ? people[event.target] : null
  return {
    ...event, secret: { ...event.secret, facts: event.facts },
    facts: [...event.facts.filter((f) => !/\d/.test(f.text[0])).map(({ text, page }) => ({ text, page })), ...(target && !target.known ? [{ text: [`${target.name}: ${look(target)[0]}.`, `${target.name}: ${look(target)[1]}.`] as [string, string], page: null }] : [])],
  }
}

class Run {
  sc: Scene
  readonly before: Scene
  m: Memory
  events: Happening[] = []
  refused: string[] = []
  items: Applied['items'] = []
  data: PartyData
  ctx: Context
  constructor(data: PartyData, ctx: Context) { this.data = data; this.ctx = ctx; this.m = memory(data); this.sc = this.before = sceneOf(data, ctx) }
  take(out: Outcome) { this.sc = out.scene; this.events.push(...out.events) }
  attempt(name: string, work: () => void) {
    try { work() } catch (err) {
      if (!(err instanceof RuleError)) throw err
      this.refused.push(`${name}: ${err.text[1]}`)
    }
  }
  done(): Applied {
    const hp = (id: string, s: Scene) => (id === 'player' ? s.player.hp : s.people[id]?.hp ?? s.fight?.foes.find((f) => f.id === id)?.hp ?? 0)
    const moved = this.before.fight && this.sc.fight ? ['player', ...Object.keys(this.sc.people), ...this.sc.fight.foes.map((f) => f.id)].map((id) => ({ target: id, amount: hp(id, this.sc) - hp(id, this.before) })) : []
    const healed = this.sc.player.hp !== this.before.player.hp
    const profiles = { ...this.data.profiles }
    for (const [id, p] of Object.entries(this.sc.people)) profiles[id] = { ...profiles[id], profile: p }
    const { fight, helps, refused } = this.sc
    const rules: Memory = { ...this.m, fight, helps, refused, playerHp: fight ? this.sc.player.hp : null }
    return {
      ...unchanged({ ...this.data, profiles, rules: rules as unknown as Raw }), playerHp: healed ? this.sc.player.hp : null, items: this.items, refused: this.refused,
      events: this.events.map((e) => readable(e, this.sc.people)),
      damage: moved.filter((x) => x.amount < 0).map((x) => ({ ...x, amount: -x.amount })), healing: moved.filter((x) => x.amount > 0),
    }
  }
}

const edge = (v: unknown) => whole(v, -1, 1, 0) as Edge
const reach = (raw: Raw) => ({ feet: raw.feet == null ? NaN : whole(raw.feet, 0, 1000, NaN), ...(typeof raw.sees === 'boolean' && { sees: raw.sees }), ...(typeof raw.speaks === 'boolean' && { speaks: raw.speaks }) })
function action({ do: what, target, raw }: Act): DndAction | null {
  switch (what) {
    case 'attack': return { type: 'attack', attack: words(raw.with, 60), target, edge: edge(raw.edge), ...reach(raw) }
    case 'cast': return { type: 'cast', spell: words(raw.spell, 60), target, edge: edge(raw.edge), ...(raw.slot != null && { slot: whole(raw.slot, 1, 9, 1) }), ...(raw.foeSave != null && { foeSave: whole(raw.foeSave, -5, 15, 0) }), ...reach(raw) }
    case 'helpCheck': return { type: 'helpCheck', target, skill: words(raw.skill, 40), ...reach(raw) }
    case 'helpAttack': return { type: 'helpAttack', foe: target, ...reach(raw) }
    case 'stabilize': return { type: 'stabilize', target, ...reach(raw) }
    case 'check': return { type: 'check', skill: words(raw.skill, 40), dc: whole(raw.dc, 1, 30, 15), edge: edge(raw.edge), reason: words(raw.reason, 200) }
    case 'give': return { type: 'give', target, item: words(raw.item, 80), count: whole(raw.count, 1, 100, 1), feet: reach(raw).feet }
    case 'use': return { type: 'use', what: oneOf(raw.what, ['dodge', 'dash', 'disengage', 'hide', 'search', 'study', 'ready'], 'ready') }
    default: return null
  }
}

/** What the player does to or with a companion. Their own attacks and spells stay with the storyteller. */
function byPlayer(run: Run, { do: what, target, raw }: Act) {
  const { ctx } = run
  if (what === 'influence') {
    const skill = skillId(words(raw.approach, 40)) ?? 'Persuasion'
    const profile = run.data.profiles[target]?.profile as Adventurer | undefined
    const out = influence(run.sc, {
      target, approach: skill, willing: oneOf(raw.willing, ['willing', 'unwilling', 'hesitant'], 'unwilling'), attitude: oneOf(raw.attitude, ['friendly', 'indifferent', 'hostile'], 'indifferent'),
      intelligence: profile?.abilities.int ?? whole(raw.intelligence, 1, 30, 10), bonus: sheetSkill(ctx, skill), edge: edge(raw.edge),
    }, ctx.rng)
    // The person may not travel with the player yet, so the event is given their id here.
    run.sc = out.scene
    run.events.push(...out.events.map((e) => ({ ...e, target })))
    if (out.events.length === 0) run.refused.push(out.agrees ? 'They are willing. No roll is needed.' : 'They are unwilling. No roll can change it: they refuse, and may suggest something else.')
  } else if (what === 'stabilize') run.take(stabilizeBy(run.sc, 'player', target, sheetSkill(ctx, 'Medicine'), reach(raw).feet, ctx.rng))
  else if (what === 'heal') {
    const dice = diceText(raw.dice)
    const person = run.sc.people[target]
    if (!dice || !person || person.dead) return
    const sides = parseDice(dice)
    const rolled = sides.map(ctx.rng)
    const flat = whole(raw.flat, 0, 15, 0)
    const total = Math.max(0, rolled.reduce((a, b) => a + b, 0) + flat)
    const sc = structuredClone(run.sc)
    const p = sc.people[target]
    p.hp = Math.min(p.maxHp, p.hp + total)
    if (p.hp > 0 && p.zero) { p.zero = null; p.conditions = p.conditions.filter((c) => c !== 'unconscious') }
    run.take({ scene: sc, events: [{ kind: 'heal', actor: null, target, title: [`${p.name} får vård`, `${p.name} is healed`], success: true, facts: [{ text: [`${p.name} får tillbaka ${p.hp - person.hp} HP.`, `${p.name} regains ${p.hp - person.hp} HP.`], page: null, calc: `${rolled.join(' + ')} + ${flat} = ${total}`, throws: amount(HEALING, sides, rolled, flat, total) }] }] })
  } else if (what === 'give') {
    if (!(reach(raw).feet <= 5)) throw new RuleError('Ni står för långt ifrån varandra.', 'They are too far apart.')
    const item = ctx.items.find((i) => i.name.toLowerCase() === words(raw.item, 80).toLowerCase())
    const count = whole(raw.count, 1, 100, 1)
    if (!run.sc.people[target] || !item || item.quantity < count || run.items.some((x) => 'id' in x && x.id === item.id)) throw new RuleError('Den saken finns inte att ge.', 'There is no such thing to give.')
    const sc = structuredClone(run.sc)
    addItem(sc.people[target], item.name, count)
    run.items.push({ id: item.id, delta: -count })
    run.take({ scene: sc, events: [{ kind: 'give', actor: null, target, title: [`Du ger ${sc.people[target].name}: ${item.name}`, `You give ${sc.people[target].name}: ${item.name}`], success: null, facts: [{ text: [`${count} × ${item.name} byter ägare.`, `${count} × ${item.name} changes hands.`], page: null }] }] })
  } else if (what === 'helpUsed') {
    // The player's roll is made at the table. The first that fits uses the help up.
    const sc = structuredClone(run.sc)
    const skill = skillId(words(raw.skill, 40))
    const at = sc.helps.findIndex((h) => (h.to === 'player' || h.to === '*') && (h.kind === 'attack' ? h.foe === target : h.skill === skill))
    if (at >= 0) { sc.helps.splice(at, 1); run.sc = sc }
  }
}

function strike(run: Run, act: Act) {
  const target = run.sc.people[act.target]
  if (!target) return
  const known = run.m.strikes[act.who] ?? []
  const name = words(act.raw.with, 60) || 'Attack'
  let attack = known.find((a) => a.name.toLowerCase() === name.toLowerCase())
  if (!attack) {
    const dice = diceText(act.raw.dice)
    if (!dice) return
    attack = { name, dice, bonus: whole(act.raw.bonus, -2, 19, 3), flat: whole(act.raw.flat, -3, 15, 0), damageType: words(act.raw.damageType, 20) || 'slashing' }
    run.m = { ...run.m, strikes: { ...run.m.strikes, [act.who]: [...known, attack] } }
  }
  run.take(foeAttack(run.sc, act.who, act.target, { ...attack, edge: edge(act.raw.edge), nonlethal: act.raw.nonlethal === true }, run.ctx.rng))
}

const pool = (v: unknown) => { const o = object(v); const max = whole(o?.max ?? v, 0, 30, 0); return { current: whole(o?.current, 0, max, max), max } }
function spell(v: unknown): Spell | null {
  const s = object(v)
  if (!s || !words(s.name, 60)) return null
  const [heal, attack, save] = [object(s.heal), object(s.attack), object(s.save)]
  const more = (o: Raw) => diceText(o.more) ?? ''
  return {
    name: words(s.name, 60), level: whole(s.level, 0, 9, 0), time: oneOf(s.time, ['action', 'bonus'], 'action'), feet: whole(s.feet, 0, 1000, 5), verbal: s.verbal !== false, sight: s.sight !== false, concentration: s.concentration === true,
    ...(heal && diceText(heal.dice) && { heal: { dice: diceText(heal.dice)!, more: more(heal), bonus: whole(heal.bonus, 0, 10, 0) } }),
    ...(attack && diceText(attack.dice) && { attack: { bonus: whole(attack.bonus, -2, 19, 0), dice: diceText(attack.dice)!, more: more(attack), damageType: words(attack.damageType, 20) } }),
    ...(save && diceText(save.dice) && { save: { ability: oneOf(save.ability, ABILITIES, 'dex'), dc: whole(save.dc, 5, 30, 10), dice: diceText(save.dice)!, more: more(save), damageType: words(save.damageType, 20), half: save.half === true } }),
    ...(s.perDay != null && { perDay: pool(s.perDay) }),
  }
}
const bonuses = (v: unknown, name: (key: string) => string | null) => Object.fromEntries(Object.entries(object(v) ?? {}).flatMap(([k, n]) => (name(k) ? [[name(k)!, whole(n, -5, 20, 0)]] : [])))

export const dndParty: PartyEngine = {
  rules: 'dnd-2024',
  waits: () => false,

  profile(raw, npc): Adventurer {
    const abilities = object(raw.abilities) ?? {}
    const scores = Object.fromEntries(ABILITIES.map((a) => [a, whole(abilities[a], 1, 30, 10)])) as Adventurer['abilities']
    const maxHp = whole(raw.maxHp, 1, 700, 4)
    const die = object(raw.hitDice)
    return {
      name: npc.name, source: words(raw.source, 80) || 'Game master', hp: whole(raw.hp, 0, maxHp, maxHp), maxHp, tempHp: 0, ac: whole(raw.ac, 1, 30, 10), speed: whole(raw.speed, 0, 120, 30),
      initiative: whole(raw.initiative, -5, 20, modifier(scores.dex)), abilities: scores,
      saves: bonuses(raw.saves, (k) => ABILITIES.find((a) => a === k.toLowerCase()) ?? null), skills: bonuses(raw.skills, skillId), tools: texts(raw.tools, 8),
      senses: texts(raw.senses, 6), languages: texts(raw.languages, 10), resist: texts(raw.resist, 13, 20), immune: texts(raw.immune, 13, 20), vulnerable: texts(raw.vulnerable, 13, 20),
      attacks: list(raw.attacks, 6).flatMap((v) => {
        const a = object(v)
        const dice = diceText(a?.dice)
        const range = oneOf(a?.range, ['melee', 'ranged'], 'melee')
        return a && dice && words(a.name, 60) ? [{ name: words(a.name, 60), bonus: whole(a.bonus, -5, 19, 0), dice, flat: whole(a.flat, -5, 15, 0), damageType: words(a.damageType, 20), range, feet: whole(a.feet, 5, 600, range === 'melee' ? 5 : 80), ...(words(a.ammo, 40) && { ammo: words(a.ammo, 40) }) }] : []
      }),
      spells: list(raw.spells, 20).map(spell).filter((s) => s !== null),
      slots: Object.fromEntries(Object.entries(object(raw.slots) ?? {}).filter(([level]) => /^[1-9]$/.test(level)).map(([level, v]) => [level, pool(v)])),
      resources: Object.fromEntries(Object.entries(object(raw.resources) ?? {}).slice(0, 8).map(([name, v]) => [name.slice(0, 40), { ...pool(v), recharge: oneOf(object(v)?.recharge, ['short', 'long', 'dawn'], 'long') }])),
      hitDice: die ? { die: [6, 8, 10, 12, 20, 4].find((d) => d === Number(die.die)) ?? 8, ...pool(die) } : null,
      items: list(raw.items, 20).flatMap((v) => { const i = object(v); return i && words(i.name, 80) ? [{ name: words(i.name, 80), count: whole(i.count, 1, 200, 1) }] : [] }),
      conditions: [], concentration: null, zeroHp: oneOf(raw.zeroHp, ['death', 'saves'], 'death'), zero: null, dead: false, known: raw.known !== false, turn: null,
    }
  },
  profileGuide: () => `{ "source": "Commoner", "maxHp": 4, "hp": 4, "ac": 10, "speed": 30, "initiative": 0,
  "abilities": { "str": 10, "dex": 10, "con": 10, "int": 10, "wis": 10, "cha": 10 }, "saves": { "wis": 4 }, "skills": { "Religion": 4 }, "tools": [], "senses": [], "languages": ["Common"],
  "resist": [], "immune": [], "vulnerable": [], "attacks": [{ "name": "Club", "bonus": 2, "dice": "1d4", "flat": 0, "damageType": "bludgeoning", "range": "melee", "feet": 5, "ammo": "" }],
  "spells": [{ "name": "Healing Word", "level": 1, "time": "bonus", "feet": 60, "verbal": true, "sight": true, "concentration": false, "heal": { "dice": "2d4", "more": "2d4", "bonus": 3 } }], "slots": { "1": 2 },
  "resources": {}, "hitDice": { "die": 8, "max": 1 }, "items": [], "zeroHp": "death", "known": true }
- Use the person's stat block from the campaign if there is one, or the closest published one. All bonuses are the finished numbers in it, with proficiency already added.
- Magic only when the stat block has it. A profession such as priest gives no spells and no class. Spells a stat block can use a number of times each day get "perDay": 1 and no slots. A spell attack has "attack": { "bonus", "dice", "more", "damageType" }, one with a saving throw has "save": { "ability", "dc", "dice", "more", "damageType", "half" }.
- "zeroHp": "death" as for any monster, or "saves" when this person is important enough to follow the rules of a player character at 0 HP. This is decided now, before it is needed.
- "known": false when the player should not see the numbers yet.
- "items": only what the person has been seen carrying in the story, and the ammunition of their stat block.`,

  card(profile, data, id): AdventurerCard {
    const p = profile as Adventurer
    const m = memory(data)
    const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`)
    const shared = { rules: 'dnd-2024' as const, look: look(p), conditions: p.conditions, concentration: p.concentration, zero: p.zero && { state: p.zero.state, successes: p.zero.successes, failures: p.zero.failures } }
    if (!p.known) return {
      ...shared, health: null, tempHp: 0, ac: null, speed: null, initiative: null, zeroHp: null, abilities: [], skills: [], saves: [], tools: [], senses: [], languages: [], defenses: [], attacks: [], spells: [], slots: [], resources: [], hitDice: null, items: [],
      turn: m.fight ? { action: false, bonus: false, reaction: false, initiative: m.fight.order.find((o) => o.id === id)?.initiative ?? null } : null,
    }
    const defense = (list: string[], sv: string, en: string) => list.map((x): [string, string] => [`${sv}: ${x}`, `${en}: ${x}`])
    return {
      ...shared, health: { current: p.hp, max: p.maxHp }, tempHp: p.tempHp, ac: p.ac, speed: p.speed, initiative: p.initiative, zeroHp: p.zeroHp,
      abilities: ABILITIES.map((a) => ({ id: a, score: p.abilities[a], modifier: modifier(p.abilities[a]) })),
      skills: Object.entries(p.skills).map(([s, n]) => ({ id: s, name: SKILLS[s].name, value: signed(n) })),
      saves: ABILITIES.flatMap((a) => (p.saves[a] === undefined ? [] : [{ id: a, name: [a.toUpperCase(), a.toUpperCase()] as [string, string], value: signed(p.saves[a]!) }])),
      tools: p.tools, senses: p.senses, languages: p.languages,
      defenses: [...defense(p.resist, 'Resistens', 'Resistance'), ...defense(p.immune, 'Immunitet', 'Immunity'), ...defense(p.vulnerable, 'Sårbarhet', 'Vulnerability')],
      attacks: p.attacks.map((a) => ({ name: a.name, bonus: a.bonus, damage: `${a.dice}${a.flat ? ` ${a.flat < 0 ? '−' : '+'} ${Math.abs(a.flat)}` : ''}${a.damageType ? ` ${a.damageType}` : ''}`, range: `${a.feet} ft` })),
      spells: p.spells.map((s) => ({ name: s.name, detail: s.perDay ? [`${s.perDay.current} av ${s.perDay.max} per dag`, `${s.perDay.current} of ${s.perDay.max} per day`] : s.level === 0 ? ['Cantrip', 'Cantrip'] : [`Nivå ${s.level}`, `Level ${s.level}`] })),
      slots: Object.entries(p.slots).map(([level, s]) => ({ level: Number(level), ...s })), resources: Object.entries(p.resources).map(([name, r]) => ({ name, current: r.current, max: r.max })), hitDice: p.hitDice, items: p.items,
      turn: m.fight && p.turn ? { action: !p.turn.action, bonus: !p.turn.bonus, reaction: !p.turn.reaction, initiative: m.fight.order.find((o) => o.id === id)?.initiative ?? null } : null,
    }
  },
  needsCare: (profile) => { const p = profile as Adventurer; return !p.dead && (p.hp === 0 || !!p.zero) },
  dead: (profile) => (profile as Adventurer).dead,
  canAct: (profile) => able(profile as Adventurer),
  revive: (profile) => ({ ...profile as Adventurer, dead: false, hp: 1, zero: null, conditions: [], concentration: null, turn: null }),
  player: (ctx, data) => ({ name: ctx.campaign.character_name ?? '', health: health(ctx, memory(data)), ac: number(ctx.sheet?.ac) }),
  initiative: (data) => { const { fight } = memory(data); return fight && Object.fromEntries(fight.order.map((o) => [o.id, o.initiative])) },

  acts: ['attack', 'cast', 'helpCheck', 'helpAttack', 'stabilize', 'check', 'give', 'use', 'influence', 'heal', 'helpUsed', 'strike', 'harm'],
  guide: `Acts. "feet" is the distance to the target, "sees" and "speaks" say whether the actor can. State them truthfully: the app refuses what the rules do not allow.
- { "who": ref, "do": "attack", "with": "Mace", "target": enemy id, "feet": 5, "edge": 0 }: edge 1 advantage, -1 disadvantage from the situation.
- { "who": ref, "do": "cast", "spell": "Healing Word", "target": ref, "player" or enemy id, "feet": 20, "sees": true, "speaks": true, "slot": 1, "foeSave": 2 }: foeSave is the enemy's own bonus, only for a spell with a saving throw.
- { "who": ref, "do": "helpCheck", "target": ref or "player", "skill": "Religion", "feet": 5 }, { "who": ref, "do": "helpAttack", "target": enemy id, "feet": 5 }: Help.
- { "who": ref, "do": "stabilize", "target": ref, "feet": 5 }, { "who": ref, "do": "check", "skill": "Perception", "dc": 13, "reason": "..." }, { "who": ref, "do": "give", "target": ref or "player", "item": "Rope", "count": 1, "feet": 5 }, { "who": ref, "do": "use", "what": "dodge|dash|disengage|hide|search|study|ready" }.
- { "who": "player", "do": "influence", "target": ref, "approach": "Persuasion", "willing": "willing|unwilling|hesitant", "attitude": "friendly|indifferent|hostile", "intelligence": 14 }: when the player asks someone for something. Hesitant only when they could truly go either way: only then does the app roll. What is against their limits is unwilling, however well the player argues.
- { "who": "player", "do": "stabilize|give|heal", "target": ref, "feet": 5, "item": "...", "dice": "2d8", "flat": 3 }: when the player does that to a companion. "heal" is for the player's own spell or potion.
- { "who": "player", "do": "helpUsed", "target": enemy id, "skill": "..." }: when the player's roll in this message used help they had.
- { "who": enemy id, "do": "strike", "target": ref, "with": "Claw", "bonus": 4, "dice": "1d6", "flat": 2, "damageType": "slashing" }: an enemy attacks a companion. Use its stat block.
- { "who": "world", "do": "harm", "target": ref, "dice": "2d6", "damageType": "fire", "reason": "..." }: a trap, a fall.
"round": true when this message plays out a new round of a fight, or when time passes for someone who is dying. Each person then has an action, and a bonus action only for something that costs one.`,

  describe(data, _ctx, id) {
    const p = data.profiles[id].profile as Adventurer
    return [
      p.dead ? 'DEAD' : p.zero ? `${p.zero.state.toUpperCase()} at ${p.hp} HP, unconscious` : `HP ${p.hp} of ${p.maxHp}`, `AC ${p.ac}, speed ${p.speed}`, p.known ? '' : 'the player does not know these numbers: never state them',
      p.conditions.length > 0 && `conditions: ${p.conditions.join(', ')}`, p.concentration && `concentrating on ${p.concentration}`,
      `INT ${p.abilities.int}`, Object.keys(p.skills).length > 0 && `skills: ${Object.entries(p.skills).map(([s, n]) => `${s} ${n}`).join(', ')}`,
      `attacks: ${p.attacks.map((a) => `${a.name} (${a.feet} ft)`).join(', ') || 'none'}`,
      p.spells.length > 0 && `spells: ${p.spells.map((s) => `${s.name}${s.perDay ? ` ${s.perDay.current}/day` : s.level ? ` level ${s.level}` : ''}`).join(', ')}. Slots: ${Object.entries(p.slots).map(([l, s]) => `level ${l}: ${s.current}`).join(', ') || 'none'}`,
      p.items.length > 0 && `carries: ${p.items.map((i) => `${i.count} ${i.name}`).join(', ')}`,
    ].filter(Boolean).join('. ')
  },
  scene(data, ctx) {
    const m = memory(data)
    const hp = health(ctx, m)
    const name = (id: string) => (id === 'player' ? 'player' : m.fight?.foes.find((f) => f.id === id)?.name ?? (data.profiles[id]?.profile as Adventurer | undefined)?.name ?? id)
    return [
      hp && `Player: ${hp.current} of ${hp.max} HP`,
      m.fight && `Fight. Order: ${m.fight.order.map((o) => `${name(o.id)} ${o.initiative}`).join(', ')}. Enemies: ${m.fight.foes.filter((f) => f.hp > 0).map((f) => `${f.name} [${f.id}] ${f.hp}/${f.maxHp} HP`).join('; ')}`,
      m.helps.length > 0 && `Help waiting: ${m.helps.map((h) => (h.kind === 'attack' ? `advantage on the next attack by an ally against ${name(h.foe!)}` : `advantage on ${name(h.to)}'s next ${h.skill} check`)).join('; ')}`,
    ].filter(Boolean).join('\n')
  },

  run(data, ctx, plan) {
    const run = new Run(data, ctx)
    const people = Object.keys(run.sc.people)
    const order = run.sc.fight?.order.map((o) => o.id) ?? ['player', ...people]
    const place = (who: string) => { const at = order.indexOf(who); return at < 0 ? order.length : at }
    const acts = [...plan.acts].sort((a, b) => place(a.who) - place(b.who))
    const turns = plan.round ? [...order, ...people.filter((id) => !order.includes(id))] : []
    const act = (one: Act) => run.attempt(run.sc.people[one.who]?.name ?? one.who, () => {
      if (one.who === 'player') return byPlayer(run, one)
      if (one.do === 'harm') {
        const dice = diceText(one.raw.dice)
        const why = words(one.raw.reason, 120) || 'Harm'
        if (one.who === 'world' && dice && run.sc.people[one.target]) run.take(harm(run.sc, one.target, parseDice(dice).reduce((a, d) => a + ctx.rng(d), 0) + whole(one.raw.flat, 0, 30, 0), words(one.raw.damageType, 20), [why, why], ctx.rng))
        return
      }
      if (run.sc.fight?.foes.some((f) => f.id === one.who)) return one.do === 'strike' ? strike(run, one) : undefined
      const chosen = action(one)
      if (!chosen || !run.sc.people[one.who]) return
      run.take(companionAct(run.sc, one.who, chosen, ctx.rng))
      const event = run.events.at(-1)
      if (event?.kind === 'give' && one.target === 'player') run.items.push({ name: String(event.secret!.item), delta: Number(event.secret!.count) })
    })
    if (plan.round) for (const id of turns) {
      if (run.sc.people[id] || id === 'player') run.take(startTurn(run.sc, id, ctx.rng))
      for (const one of acts.filter((a) => a.who === id)) act(one)
    }
    for (const one of acts) if (!turns.includes(one.who)) act(one)
    if (plan.round && run.sc.fight) run.sc = { ...run.sc, fight: { ...run.sc.fight, round: run.sc.fight.round + 1 } }
    return run.done()
  },
  settle(data, ctx) {
    const run = new Run(data, ctx)
    run.take(passTime(run.sc, ctx.rng))
    const day = Math.floor((ctx.now - 6 * 60) / 1440)
    if (run.m.day !== null && day > run.m.day) for (const p of Object.values(run.sc.people)) for (const r of Object.values(p.resources)) if (r.recharge === 'dawn') r.current = r.max
    run.m = { ...run.m, day }
    return run.done()
  },
  reported(data, ctx, report) {
    const run = new Run(data, ctx)
    const start = object(report.combatStart)
    const enemies = list(start?.enemies, 20).flatMap((v) => { const e = object(v); return e && words(e.name, 80) ? [e] : [] })
    if (start && enemies.length > 0) {
      const names = enemies.map((e) => String(e.name))
      run.m = { ...run.m, strikes: {} }
      run.sc = startFight(run.sc, {
        foes: enemies.map((e, i) => { const max = whole(object(e.hp)?.max, 1, 2000, 1); return { id: enemyId(names[i], i, names), name: names[i], ac: whole(e.ac, 1, 30, 10), hp: whole(object(e.hp)?.current, 0, max, max), maxHp: max, initiative: whole(e.initiative, -5, 40, 10) } }),
        playerInitiative: whole(start.playerInitiative, -5, 40, 10),
        surprised: Object.keys(run.sc.people).filter((id) => texts(start.surprised, 10).some((ref) => id.startsWith(ref))),
      }, ctx.rng)
    }
    const { fight } = run.sc
    if (fight) {
      const sc = structuredClone(run.sc)
      const change = (v: unknown, sign: 1 | -1) => {
        const target = words(object(v)?.target, 100)
        const amount = whole(object(v)?.amount, 0, 2000, 0) * sign
        // Only the enemies and the player. A companion's health is never the storyteller's to change.
        if (target === 'player') sc.player.hp = Math.max(0, Math.min(sc.player.maxHp, sc.player.hp + amount))
        const foe = sc.fight!.foes.find((f) => f.id === target)
        if (foe) foe.hp = Math.max(0, Math.min(foe.maxHp, foe.hp + amount))
      }
      for (const v of list(report.combatDamage, 30)) change(v, -1)
      for (const v of list(report.combatHealing, 30)) change(v, 1)
      run.sc = sc
    }
    if (report.combatEnd === true) run.sc = endFight(run.sc)
    if (report.restType === 'short' || report.restType === 'long') {
      const long = report.restType === 'long'
      const hours = number(report.timeAdvance)
      // One long rest a day: sixteen hours must pass before the next begins.
      const tooSoon = long && run.m.lastLongRest !== null && ctx.now - run.m.lastLongRest < 24 * 60
      if (!tooSoon && !run.sc.fight && (hours === null || hours >= (long ? 8 : 1))) {
        run.take(rest(run.sc, report.restType, ctx.rng))
        if (long) run.m = { ...run.m, lastLongRest: ctx.now }
      }
    }
    // The player's health in a fight is already in their tracker.
    return { ...run.done(), playerHp: null, damage: [], healing: [] }
  },
}
