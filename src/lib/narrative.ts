// Pure text helpers shared by the server (what gets saved) and the client
// (what gets shown). Keep this file free of "@/..." imports: the server
// bundles it with relative paths.

/** Fenced blocks the DM uses to talk to the app. Never meant for the player. */
const CONTROL_BLOCK = /```(?:gamestate|speech|suggestions)[\s\S]*?(?:```|$)/g

export function stripOracleText(text: string): string {
  return text
    .replace(/\[Oracle:.*?\]/g, '')
    .replace(/^>?\s*Roll:\s*\d+.*$/gim, '')
    .replace(/^>?\s*\d+\s*[—–-]\s*(Exceptional\s+)?(Yes|No|Extreme\s+Yes|Extreme\s+No)\.?.*$/gim, '')
    .replace(/\n{3,}/g, '\n\n')
}

/** The version of a DM reply that is safe to show and to store. */
export function cleanNarrative(raw: string): string {
  return stripOracleText(raw.replace(CONTROL_BLOCK, '')).trim()
}

/** Plain prose: no Markdown markers and no [danger]/[clue] tags. */
export function toPlainText(text: string): string {
  return text
    .replace(/\[\/?(?:danger|clue)\]/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^[-*]\s+/gm, '')
    .replace(/^\s*-{3,}\s*$/gm, '')
    .replace(/(\*{1,3}|_{2})(?=\S)([\s\S]*?\S)\1/g, '$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n\n')
    .trim()
}

export function splitSentences(text: string): string[] {
  return (
    toPlainText(text)
      .replace(/\s+/g, ' ')
      .match(/[^.!?…]+(?:[.!?…]+["”’»')]*|$)/g)
      ?.map((s) => s.trim())
      .filter(Boolean) ?? []
  )
}

/**
 * The closing sentences of a text. Used when no recap was written: the end of
 * a diary entry or scene is closest to where the player stopped.
 */
export function closingExcerpt(text: string | null | undefined, count = 2, maxLength = 280): string | null {
  if (!text) return null
  const picked = splitSentences(text).slice(-count).join(' ')
  if (!picked) return null
  if (picked.length <= maxLength) return picked
  return `${picked.slice(0, maxLength).replace(/\s+\S*$/, '')}…`
}

/** Opening sentences, for chapter ingresses. */
export function openingExcerpt(text: string | null | undefined, count = 2, maxLength = 220): string | null {
  if (!text) return null
  const picked = splitSentences(text).slice(0, count).join(' ')
  if (!picked) return null
  if (picked.length <= maxLength) return picked
  return `${picked.slice(0, maxLength).replace(/\s+\S*$/, '')}…`
}

const ABILITY = 'Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma'
const ROLL_REQUEST = new RegExp(
  `\\b(?:Make|Give me|Roll)\\s+(?:an?\\s+)?(?:DC\\s*\\d+\\s+)?((?:${ABILITY})(?:\\s*\\([^)]+\\))?|[A-Z][a-z]+(?: of [A-Z][a-z]+| Handling)?)\\s+(check|saving throw|save)\\b`,
)

/**
 * The roll the DM is waiting for, read from the latest reply. Derived from the
 * saved text, so a reload shows the same pending roll without extra storage.
 */
export function detectPendingRoll(lastReply: string | null | undefined): string | null {
  if (!lastReply) return null
  const match = toPlainText(lastReply).match(ROLL_REQUEST)
  return match ? `${match[1]} ${match[2]}` : null
}

/** The number to reach, when the same request says it. Null when the player has not been told. */
export function detectRollTarget(lastReply: string | null | undefined): number | null {
  if (!lastReply) return null
  const text = toPlainText(lastReply)
  const request = text.match(ROLL_REQUEST)
  if (!request) return null
  const inside = request[0].match(/DC\s*(\d+)/)
  const after = text.slice(request.index! + request[0].length).match(/^[^.!?\n]{0,30}?\bDC\s*(\d+)/)
  const dc = inside ?? after
  return dc ? Number(dc[1]) : null
}

const DICE_DISPLAY = /^🎲\s*(\d{1,2})$/u

export function diceDisplay(result: number): string {
  return `🎲 ${result}`
}

export function parseDiceDisplay(text: string): number | null {
  const match = text.trim().match(DICE_DISPLAY)
  return match ? Number(match[1]) : null
}

/** Rebuilds what the DM should receive from what was shown and saved. */
export function toModelMessage(displayed: string): string {
  const roll = parseDiceDisplay(displayed)
  return roll == null
    ? displayed
    : `[Skill Check Result: ${roll}] The player rolled a ${roll}. Narrate the outcome.`
}
