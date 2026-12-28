import type { GameInfo } from '../types'

export const LAST_STANDING: GameInfo = {
  id: 'last-standing',
  name: 'Last Standing',
  shortName: 'Last Standing',
  tagline: ['Överlev i ruinerna av världen vi kände.', 'Survive in the ruins of the world we knew.'],
  rulesets: [{ id: 'core-1', name: 'Last Standing, grundboken' }],
  schemaVersion: 1,
  theme: 'last-standing',
  features: ['rule-engine'],
  optionalRules: [
    { id: 'morality', page: 30, houseRule: false, name: ['Moral', 'Morality'], description: ['Välj en moralisk hållning som ger +1 i en färdighet.', 'Choose a moral stance that gives +1 to one skill.'] },
    { id: 'lootAttempts', page: 104, houseRule: false, name: ['Begränsade sökförsök', 'Limited looting attempts'], description: ['Ett T10-slag avgör hur många gånger ett område kan genomsökas.', 'A d10 decides how many times an area can be searched.'] },
    { id: 'trauma', page: 35, houseRule: false, name: ['Trauma', 'Trauma'], description: ['Svåra händelser ger psykiska följder i tre steg.', 'Terrible events leave marks in three stages.'] },
    { id: 'grounded', page: 36, houseRule: false, name: ['Grounded', 'Grounded'], description: ['Dubbel skada, knappare fynd och ingen startutrustning.', 'Double damage, scarcer supplies and no starting equipment.'] },
    { id: 'groundedClickers', page: 37, houseRule: false, name: ['Grounded Clickers', 'Grounded Clickers'], description: ['En Clicker som skadar dig tar all din hälsa.', 'A Clicker that hurts you takes all your health.'] },
    { id: 'soloRescue', page: null, houseRule: true, name: ['Soloräddning', 'Solo rescue'], description: ['En gång per kampanj överlever du ett dödligt slag. Du vaknar med 1 hälsa och utan delar och piller.', 'Once per campaign you survive a deadly blow. You wake with 1 health and without parts and pills.'] },
    { id: 'soloHelper', page: null, houseRule: true, name: ['Hjälpande hand', 'Helping hand'], description: ['Utan sällskap får du använda ett föremål i miljön som din partner när du ska nå högt.', 'Without company, something in the surroundings may stand in for your partner when you climb.'] },
  ],
  exampleRoll: ['T10 + 1 mot svårighet 7', 'd10 + 1 against difficulty 7'],
  cover: '/games/last-standing/omslag-360.webp',
  narrator: { name: 'Joel Miller', voiceId: 'lime-fern-6875__joel_miller' },
  terms: {
    newCampaign: ['Ny Last Standing-kampanj', 'New Last Standing campaign'],
    diary: ['Överlevarjournal', "Survivor's journal"],
    firstCharacter: ['Skapa din första överlevare', 'Create your first survivor'],
    character: ['Din överlevare', 'Your survivor'],
    begin: ['Börja berättelsen', 'Begin the story'],
    resume: ['Fortsätt överleva', 'Continue surviving'],
    readDiary: ['Läs journalen', 'Read the journal'],
    defaultSetting: 'North America, twenty years after the Cordyceps outbreak',
  },
}
