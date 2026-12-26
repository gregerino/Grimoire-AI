import { toPlainText } from './narrative'

/** What is read aloud: the story without dice, rules and formatting. */
export function cleanForSpeech(text: string): string {
  return toPlainText(
    text
      .replace(/```[\s\S]*?```/g, '')
      .replace(/^#{1,3}\s+.+$/gm, '')
      .replace(/\[\/?(?:danger|clue)\]/g, '')
      .replace(/\[.*?\]\(.*?\)/g, '')
      .replace(/\[.*?\]/g, '')
      .replace(/^>?\s*Roll:\s*\d+.*$/gim, '')
      .replace(/^>?\s*\d+\s*[—–-]\s*(Exceptional\s+)?(Yes|No|Extreme\s+Yes|Extreme\s+No)\.?.*$/gim, '')
      // "Attack roll: d20+3 = 7 vs AC 13"
      .replace(/^.*(?:attack roll|damage roll|saving throw|initiative roll|spell attack).*$/gim, '')
      // "d20+3 = 7" or "1d6 = 4"
      .replace(/^.*\d*d\d+[^=\n]*=\s*\d+.*$/gim, '')
      // Instructions to the player, including "Make a Wisdom (Insight) check."
      .replace(/^\**make an? .*check\.?\**$/gim, '')
      .replace(/^(?:now |please |go ahead and )?roll\b.*$/gim, '')
      .replace(/^as a (?:level \d+ )?[a-z]+ you\b.*$/gim, '')
      .replace(/^(?:you get |you have |you can |you may |you need to |you roll |add your |don't forget ).*\d+d\d+.*$/gim, ''),
  )
}
