import type { Bilingual } from '@/games/types'

/** Why the story is not heard. `blocked`: the browser wants a press before it makes sound. */
export type SpeechProblem = 'credits' | 'blocked' | 'failed'

export function speechProblemOf(err: unknown): SpeechProblem {
  const { code, name } = (err ?? {}) as { code?: unknown; name?: unknown }
  if (code === 'voice_credits') return 'credits'
  return name === 'NotAllowedError' ? 'blocked' : 'failed'
}

export const SPEECH_PROBLEMS: Record<SpeechProblem, Bilingual> = {
  credits: ['Rösten är tyst: krediterna hos rösttjänsten är slut. Berättelsen fortsätter i text.', 'The voice is silent: the voice service is out of credits. The story goes on as text.'],
  blocked: ['Webbläsaren stoppade ljudet. Tryck var som helst för att höra berättaren.', 'The browser stopped the sound. Press anywhere to hear the storyteller.'],
  failed: ['Rösten svarar inte just nu. Berättelsen fortsätter i text.', 'The voice is not answering right now. The story goes on as text.'],
}
