import type { Bilingual } from '../types'

export const DND_CLASSES = ['Barbarian', 'Bard', 'Cleric', 'Druid', 'Fighter', 'Monk', 'Paladin', 'Ranger', 'Rogue', 'Sorcerer', 'Warlock', 'Wizard']

export interface DndCharacter { name: string; className: string; level: number; beyondUrl: string }
export const emptyDndCharacter = (): DndCharacter => ({ name: '', className: '', level: 1, beyondUrl: '' })

export function dndSummary(c: DndCharacter): Bilingual[] {
  if (c.beyondUrl.trim()) return [['Hämtas från D&D Beyond', 'Imported from D&D Beyond']]
  if (!c.name.trim() && !c.className) return [['Karaktären får ta form i berättelsen', 'The character takes shape in the story']]
  const text = [c.name.trim(), c.className].filter(Boolean).join(', ')
  return [[`${text}, nivå ${c.level}`, `${text}, level ${c.level}`]]
}
