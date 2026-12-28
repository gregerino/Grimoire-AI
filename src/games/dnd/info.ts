import type { GameInfo } from '../types'

export const DND: GameInfo = {
  id: 'dnd',
  name: 'Dungeons & Dragons',
  shortName: 'D&D',
  tagline: ['Magi, monster och hjältar i en fantasyvärld.', 'Magic, monsters and heroes in a world of fantasy.'],
  // The only version the app has ever told the model to use.
  rulesets: [{ id: '5.5e', name: 'D&D 5.5e' }],
  schemaVersion: 1,
  theme: 'dnd',
  features: ['dnd-sheet', 'sidekicks', 'tavern-tools', 'oracle', 'initiative-tracker'],
  optionalRules: [],
  exampleRoll: ['T20 + 5 mot svårighet 15', 'd20 + 5 against difficulty 15'],
  cover: '/bg-1.jpg',
  narrator: { name: 'Amelia Tyler / BG3', voiceId: 'lime-fern-6875__amelia_tyler_bg3' },
  terms: {
    newCampaign: ['Ny D&D-kampanj', 'New D&D campaign'],
    diary: ['Äventyrsdagbok', 'Adventure diary'],
    firstCharacter: ['Skapa din första hjälte', 'Create your first hero'],
    character: ['Din hjälte', 'Your hero'],
    begin: ['Börja äventyret', 'Begin the adventure'],
    resume: ['Fortsätt äventyret', 'Continue the adventure'],
    readDiary: ['Läs dagboken', 'Read the diary'],
    defaultSetting: 'Standard fantasy',
  },
}
