// The form for a new survivor. The server checks everything again.
import type { Bilingual } from '../types'
import { BIO, CLASSES, GUN } from './data'
import { createSurvivor, RuleError, type CreationInput, type JournalField } from './state'

export type LastStandingCharacter = CreationInput
export const emptyCharacter = (): LastStandingCharacter => ({ journal: {}, tier: 'novice', classId: '', bio: {}, morality: null, weapons: {} })

export const TIERS: { id: CreationInput['tier']; name: Bilingual; gives: Bilingual; grounded: Bilingual }[] = [
  { id: 'novice', name: ['Novis', 'Novice'], gives: ['2x4, pistol, ficklampa och 100 piller', '2x4, pistol, flashlight and 100 pills'], grounded: ['Ingen utrustning', 'No equipment'] },
  { id: 'capable', name: ['Kapabel', 'Capable'], gives: ['Trubbigt vapen, hunting rifle, kort vapen, ficklampa, gasmask och 250 piller', 'Blunt weapon, hunting rifle, short gun, flashlight, gas mask and 250 pills'], grounded: ['Ingen utrustning', 'No equipment'] },
  { id: 'veteran', name: ['Veteran', 'Veteran'], gives: ['Bladvapen, valfritt långt och kort vapen, ficklampa, gasmask och 400 piller', 'Bladed weapon, any long and short gun, flashlight, gas mask and 400 pills'], grounded: ['Ingen utrustning', 'No equipment'] },
]

export const JOURNAL_LABELS: Record<JournalField, Bilingual> = {
  name: ['Namn', 'Name'], age: ['Ålder', 'Age'], region: ['Region', 'Region'], gender: ['Kön', 'Gender'], hair: ['Hår', 'Hair'], eyes: ['Ögonfärg', 'Eye color'], height: ['Längd', 'Height'],
  build: ['Kroppsbyggnad', 'Physical build'], skin: ['Hud', 'Skin'], motivation: ['Motivation', 'Motivation'], traits: ['Drag', 'Traits'], backstory: ['Bakgrund', 'Backstory'],
  travelLog: ['Reselogg', 'Travel log'], relationships: ['Relationer', 'Relationships'], objectives: ['Mål', 'Objectives'], notes: ['Anteckningar', 'Notes'],
  neutralFactions: ['Neutrala grupper', 'Neutral factions'], enemyFactions: ['Fientliga grupper', 'Enemy factions'], allyFactions: ['Allierade grupper', 'Ally factions'], kills: ['Dödade', 'Kills'],
}

export function characterProblem(c: LastStandingCharacter, rules: string[]): Bilingual | null {
  try {
    createSurvivor(c, rules)
    return null
  } catch (err) {
    if (err instanceof RuleError) return err.text
    throw err
  }
}

export function survivorSummary(c: LastStandingCharacter): Bilingual[] {
  const role = CLASSES.find((x) => x.id === c.classId)?.label
  const tier = TIERS.find((x) => x.id === c.tier)!.name
  const drive = BIO.find((q) => q.id === 'motivation')?.options.find((o) => o.id === c.bio.motivation)?.label
  const guns = [c.weapons?.long, c.weapons?.short].flatMap((id) => (id && GUN.has(id) ? [GUN.get(id)!.name] : []))
  const name = c.journal.name?.trim() ?? ''
  return [
    [[name, role?.[0], tier[0]].filter(Boolean).join(', '), [name, role?.[1], tier[1]].filter(Boolean).join(', ')],
    ...(drive ? [drive] : []),
    ...(guns.length > 0 ? [[guns.join(', '), guns.join(', ')] as Bilingual] : []),
  ]
}
