// What the app needs to know about a game before any of its rules are loaded.
// Shared by client and server: use relative imports only.

export type Bilingual = [sv: string, en: string]

export type GameFeature =
  | 'dnd-sheet' // D&D character sheet, spell slots, death saves, D&D Beyond import
  | 'sidekicks'
  | 'tavern-tools'
  | 'oracle' // Mythic chaos factor
  | 'initiative-tracker'
  | 'rule-engine' // Outcomes are calculated by code and stored on the server

export interface OptionalRule {
  id: string
  name: Bilingual
  description: Bilingual
  /** Printed page. Null for house rules, which are not in the book. */
  page: number | null
  houseRule: boolean
}

export interface GameInfo {
  /** Stable. Stored on every campaign and never reused for another game. */
  id: string
  name: string
  shortName: string
  tagline: Bilingual
  /** Newest first. The first one is used for new campaigns. */
  rulesets: { id: string; name: string }[]
  /** Version of the module's own saved data. */
  schemaVersion: number
  /** Matches a [data-theme] block in src/index.css. */
  theme: string
  features: GameFeature[]
  optionalRules: OptionalRule[]
  exampleRoll: Bilingual
  cover: string
  /** Reads the story aloud. `voiceId` is the voice's id at Inworld. */
  narrator: { name: string; voiceId: string }
  terms: {
    newCampaign: Bilingual
    diary: Bilingual
    firstCharacter: Bilingual
    character: Bilingual
    begin: Bilingual
    resume: Bilingual
    readDiary: Bilingual
    /** Setting used when the player left it empty. English, for the model. */
    defaultSetting: string
  }
}
