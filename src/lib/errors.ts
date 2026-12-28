import { tr } from './i18n'

const fantasyErrors = {
  network: ['Budbäraren nådde inte fram. Kontrollera din anslutning till de yttre sfärerna.', 'The messenger never arrived. Check your connection to the outer spheres.'],
  pdfCorrupt: ['Skriftrullen är skadad eller förseglad med fientlig magi.', 'The scroll is damaged, or sealed with hostile magic.'],
  sessionTimeout: ['Dina sinnen vandrar iväg i dimman. Återvänd när du är redo.', 'Your mind drifts into the mist. Return when you are ready.'],
  apiError: ['Oraklet tiger. En mystisk kraft störde kommunikationen.', 'The oracle is silent. Something disturbed the connection.'],
  uploadFailed: ['Relikten vägrade att arkiveras. Försök igen.', 'The relic refused to be archived. Try again.'],
  notFound: ['Denna plats existerar inte i kända kartor.', 'This place is on no known map.'],
  unauthorized: ['Du saknar tillstånd att beträda dessa marker.', 'You have no leave to enter these lands.'],
  chatFailed: ['Berättarens röst tystnar i mörkret. Försök igen om en stund.', "The storyteller's voice fades. Try again in a moment."],
  deleteFailed: ['Föremålet vägrar att försvinna. Mörk magi håller det kvar.', 'The object refuses to vanish. Dark magic holds it.'],
  saveFailed: ['Krönikan kunde inte skrivas. Bläcket har torkat.', 'The chronicle could not be written. The ink has dried.'],
  loadFailed: ['Arkivet är otillgängligt. Väktaren sover.', 'The archive is closed. The keeper is asleep.'],
  ttsFailed: ['Rösten kan inte nå dig genom dimman.', 'The voice cannot reach you through the mist.'],
  imageFailed: ['Synen flimrar och bleknar bort. Illusionen misslyckades.', 'The vision flickers and fades.'],
  syncFailed: ['Länken mellan världarna bröts. Försök knyta an på nytt.', 'The link between the worlds broke. Try again.'],
} as const

/** Everywhere but in D&D, the same things are said plainly. */
const plainErrors: Record<keyof typeof fantasyErrors, readonly [sv: string, en: string]> = {
  network: ['Ingen kontakt med servern. Kontrollera anslutningen och försök igen.', 'No contact with the server. Check your connection and try again.'],
  pdfCorrupt: ['Filen kunde inte läsas som PDF.', 'The file could not be read as a PDF.'],
  sessionTimeout: ['Det tog för lång tid. Försök igen.', 'It took too long. Try again.'],
  apiError: ['Något gick fel. Inget har gått förlorat. Försök igen.', 'Something went wrong. Nothing is lost. Try again.'],
  uploadFailed: ['Filen kunde inte laddas upp. Försök igen.', 'The file could not be uploaded. Try again.'],
  notFound: ['Det här finns inte längre.', 'This no longer exists.'],
  unauthorized: ['Du behöver logga in igen.', 'You need to sign in again.'],
  chatFailed: ['Svaret avbröts. Försök igen.', 'The answer was cut off. Try again.'],
  deleteFailed: ['Det kunde inte tas bort. Försök igen.', 'It could not be removed. Try again.'],
  saveFailed: ['Det kunde inte sparas. Försök igen.', 'It could not be saved. Try again.'],
  loadFailed: ['Det kunde inte hämtas. Försök igen.', 'It could not be loaded. Try again.'],
  ttsFailed: ['Uppläsningen fungerade inte.', 'Reading aloud did not work.'],
  imageFailed: ['Bilden kunde inte skapas.', 'The picture could not be created.'],
  syncFailed: ['Synkningen misslyckades. Försök igen.', 'The sync failed. Try again.'],
}

export type FantasyErrorKey = keyof typeof fantasyErrors

export function say(key: FantasyErrorKey): string {
  const theme = typeof document === 'undefined' ? 'dnd' : document.documentElement.dataset.theme ?? 'dnd'
  const [sv, en] = (theme === 'dnd' ? fantasyErrors : plainErrors)[key]
  return tr(sv, en)
}

export function toFantasyError(error: unknown): string {
  if (error instanceof TypeError && error.message === 'Failed to fetch') {
    return say('network')
  }
  const msg = error instanceof Error ? error.message : String(error)
  if (msg.includes('timeout') || msg.includes('Timeout')) return say('sessionTimeout')
  if (msg.includes('401') || msg.includes('Unauthorized')) return say('unauthorized')
  if (msg.includes('404') || msg.includes('Not Found')) return say('notFound')
  if (msg.includes('Upload') || msg.includes('upload') || msg.includes('Storage')) return say('uploadFailed')
  return say('apiError')
}
