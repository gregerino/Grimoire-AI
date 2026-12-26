import type { Tr } from '@/lib/i18n'
import { createElement } from 'react'
import { FlaskConical, Gem, Hammer, Package, ScrollText, Shield, Swords, Wrench, type LucideIcon } from 'lucide-react'
import type { Npc, Quest, ReputationTier } from '@/types/database'

export function dispositionLabel(disposition: Npc['disposition'], tr: Tr) {
  return { friendly: tr('Vänlig', 'Friendly'), neutral: tr('Neutral', 'Neutral'), hostile: tr('Fientlig', 'Hostile') }[disposition]
}

export const dispositionColor = { friendly: 'text-forest-light', neutral: 'text-stone', hostile: 'text-blood-light' }

export function questStatusLabel(status: Quest['status'], tr: Tr) {
  return {
    rumor: tr('Rykte', 'Rumor'),
    active: tr('Pågår', 'Active'),
    completed: tr('Klart', 'Completed'),
    failed: tr('Misslyckat', 'Failed'),
  }[status]
}

const TIERS: Record<ReputationTier, [sv: string, en: string]> = {
  enemy: ['Fiende', 'Enemy'],
  unfriendly: ['Ovänlig', 'Unfriendly'],
  neutral: ['Neutral', 'Neutral'],
  friendly: ['Vänlig', 'Friendly'],
  honored: ['Aktad', 'Honored'],
  exalted: ['Högt vördad', 'Exalted'],
}
export const reputationLabel = (tier: ReputationTier, tr: Tr) => tr(...TIERS[tier])

const RARITIES: Record<string, [sv: string, en: string]> = {
  common: ['Vanlig', 'Common'],
  uncommon: ['Ovanlig', 'Uncommon'],
  rare: ['Sällsynt', 'Rare'],
  very_rare: ['Mycket sällsynt', 'Very rare'],
  legendary: ['Legendarisk', 'Legendary'],
}
export const rarityLabel = (rarity: string, tr: Tr) => tr(...(RARITIES[rarity] ?? RARITIES.common))

const ITEM_CATEGORIES: Record<string, { label: [sv: string, en: string]; icon: LucideIcon }> = {
  weapon: { label: ['Vapen', 'Weapon'], icon: Swords },
  armor: { label: ['Rustning', 'Armor'], icon: Shield },
  potion: { label: ['Dryck', 'Potion'], icon: FlaskConical },
  scroll: { label: ['Skriftrulle', 'Scroll'], icon: ScrollText },
  gear: { label: ['Utrustning', 'Gear'], icon: Wrench },
  treasure: { label: ['Skatt', 'Treasure'], icon: Gem },
  tool: { label: ['Verktyg', 'Tool'], icon: Hammer },
  other: { label: ['Övrigt', 'Other'], icon: Package },
}
export const itemCategoryLabel = (category: string, tr: Tr) => tr(...(ITEM_CATEGORIES[category] ?? ITEM_CATEGORIES.other).label)

export function ItemIcon({ category }: { category: string }) {
  const { icon } = ITEM_CATEGORIES[category] ?? ITEM_CATEGORIES.other
  return createElement(icon, { className: 'h-5 w-5 shrink-0 text-gold', strokeWidth: 1.5, 'aria-hidden': true })
}

const CONDITIONS_SV: Record<string, string> = {
  blinded: 'Blind', charmed: 'Förtrollad', deafened: 'Döv', exhaustion: 'Utmattad', frightened: 'Skrämd', grappled: 'Fasthållen',
  incapacitated: 'Oförmögen', invisible: 'Osynlig', paralyzed: 'Förlamad', petrified: 'Förstenad', poisoned: 'Förgiftad',
  prone: 'Omkullslagen', restrained: 'Fastlåst', stunned: 'Bedövad', unconscious: 'Medvetslös', concentration: 'Koncentrerad',
}
export const conditionLabel = (condition: string, tr: Tr) =>
  tr(CONDITIONS_SV[condition] ?? condition, condition.charAt(0).toUpperCase() + condition.slice(1))
