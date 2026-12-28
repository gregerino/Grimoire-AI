// The fixed story behind the token benchmark. Invented for this test: no text
// comes from a rulebook. The same turn always gives the same words.

export const OLD_PROMISE = /promised Alma to bring her brother's red scarf/i

const PLACES = ['the ferry landing', 'the empty school', 'the water tower', 'the market hall', 'the old tram depot', 'the bridge office']
const PEOPLE = ['Alma', 'Tobias', 'Ines', 'Rolf']
const ACTS = [
  'I ask {p} what happened here last night and if anyone went north.',
  'I walk slowly through {l} and look for anything useful.',
  'I sit down next to {p} and share some water. I want to know who they trust.',
  'I check the door at {l} and listen before I open it.',
  'I tell {p} that we should leave before dark.',
]
const BEATS = [
  'Dust hangs in the light by the window. {p} keeps one hand on the strap of a worn bag and looks past you, toward the road.',
  '"You ask a lot for someone who just got here," says {p}. The words are flat, but the shoulders drop a little.',
  'Something shifts on the far side of {l}. A loose sheet of tin, perhaps. It moves again, and then the wind dies.',
  'On the counter lies a ledger with half the pages torn out. The last name on the list has been underlined twice.',
  '{p} pushes a folded map toward you. The river is marked in blue ink, and beside it someone has drawn three small crosses.',
  'The floor gives a little under your boots. Rainwater has worked its way down through the ceiling and left a brown stain in the shape of a hand.',
  '"There was a group here on Tuesday. Five, maybe six. They paid well and they did not ask for a receipt." {p} almost smiles.',
  'You count four doors along the corridor of {l}. Three stand open. The fourth has a chair wedged under the handle, from this side.',
]

const fill = (text: string, n: number) => text.replaceAll('{p}', PEOPLE[n % PEOPLE.length]).replaceAll('{l}', PLACES[Math.floor(n / 4) % PLACES.length])

export function playerLine(turn: number): string {
  if (turn === 3) return "I promise Alma that I will bring her brother's red scarf back to her."
  return fill(ACTS[turn % ACTS.length], turn)
}

function story(turn: number): string {
  const beats = [0, 1, 2, 3].map((i) => fill(BEATS[(turn * 3 + i) % BEATS.length], turn + i))
  if (turn === 3) beats.push("Alma nods. You have promised Alma to bring her brother's red scarf home.")
  return [beats.slice(0, 2).join(' '), beats.slice(2).join(' ')].join('\n\n')
}

const block = (name: string, body: unknown) => `\n\n\`\`\`${name}\n${JSON.stringify(body, null, 2)}\n\`\`\``

function reply(turn: number, speech: boolean, extra: Record<string, unknown>) {
  const text = story(turn)
  let raw = text + block('suggestions', ['Ask about the road north', 'Look at the map'])
  const state: Record<string, unknown> = { ...extra }
  if (turn === 3) {
    state.memoryUpdate = "[npc] You promised Alma to bring her brother's red scarf home."
    state.storyThreads = [{ action: 'open', kind: 'promise', summary: "You promised Alma to bring her brother's red scarf home.", people: ['Alma'] }]
  } else if (turn % 2 === 0) {
    state.memoryUpdate = `[plot] Mira learned something new at ${fill('{l}', turn)} from ${fill('{p}', turn)}.`
  }
  if (turn % 5 === 0) state.npcInteraction = { npcName: fill('{p}', turn), type: 'conversation', summary: `You talked about the road north at ${fill('{l}', turn)}.`, sentiment: 'positive' }
  if (Object.keys(state).length > 0) raw += block('gamestate', state)
  if (speech) raw += block('speech', text.split('\n\n').map((part) => ({ speaker: 'narrator', text: part })))
  return { story: text, raw }
}

export const dndReply = (turn: number, speech: boolean) => reply(turn, speech, turn % 6 === 0 ? { timeAdvance: 1, hpChange: -2 } : {})
export const lastStandingReply = (turn: number, speech: boolean) => reply(turn, speech, turn % 6 === 0 ? { timeAdvance: 1 } : {})

/** About as long as one real excerpt from the library (1000 characters). */
export const sourceChunk = (turn: number, index: number) =>
  // The numbers make every passage different, as passages in a real book are.
  Array.from({ length: 8 }, (_, i) => `Excerpt ${turn}-${index}-${i}. The keeper of the crossing notes every traveller, asks for a small fee and sends word ahead when someone carries more than they should.`).join(' ').slice(0, 1000)

/**
 * A stand-in for the model's summary, about as long as the limit allows. It
 * only mentions the promise when the text it was given does.
 */
export function sceneMemory(prompt: string): string {
  const filler = Array.from({ length: 12 }, (_, i) => `- ${fill('{p}', i)} spoke with you at ${fill('{l}', i * 4)} about the road north and who can be trusted.`)
  return ['Where you are', '- You are on the way north along the river.', 'Promises and debts', ...(/red scarf/i.test(prompt) ? ["- You promised Alma to bring her brother's red scarf home."] : []), 'What happened', ...filler].join('\n')
}
