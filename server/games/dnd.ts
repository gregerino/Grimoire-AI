import { DND } from '../../src/games/dnd/info'
import { dndCampaign, dndInstructions } from '../prompts/dm-system'
import type { ServerGame } from './types'

export const dnd: ServerGame = {
  info: DND,
  narrator: 'DM',
  hero: 'a D&D adventurer',
  images: {
    portrait: 'Fantasy character portrait', portraitStyle: 'detailed fantasy oil painting, dramatic lighting, dark background.',
    place: 'Fantasy environment', placeStyle: 'detailed fantasy concept art, atmospheric, cinematic lighting.',
  },
  instructions: dndInstructions,
  campaign: (campaign, sheet) => dndCampaign(campaign, Array.isArray(sheet?.activeConditions) ? sheet.activeConditions.map(String) : []),
  fields: [
    'hpChange', 'lootFound', 'currencyFound', 'timeAdvance', 'storyThreads', 'xpGained', 'memoryUpdate', 'locationChange', 'chaosFactor', 'npcMet', 'questUpdate',
    'combatStart', 'combatDamage', 'combatHealing', 'combatEnd', 'conditionsApplied', 'conditionsLifted', 'spellSlotUsed', 'deathSaveResult', 'restType', 'hitDiceUsed', 'levelUp',
    'audio', 'locationUpdate', 'factionMet', 'reputationChange', 'npcInteraction', 'travelStart',
  ],
  chaos: true,
  excerptTitle: ['[SOURCE MATERIAL: use it for descriptions, NPCs, locations, rules and plot. Weave it in naturally. Never quote directly or break immersion.]', '[END SOURCE MATERIAL]'],
  engine: null,
}
