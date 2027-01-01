import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type VoiceProfileKey = 'narrator' | 'villain' | 'elder' | 'warrior' | 'mystic' | 'merchant'
export type TtsLanguage = 'sv' | 'en'

interface SpeechState {
  enabled: boolean
  autoRead: boolean
  ttsLanguage: TtsLanguage
  ttsVolume: number
  setEnabled: (v: boolean) => void
  setAutoRead: (v: boolean) => void
  setTtsLanguage: (v: TtsLanguage) => void
  setTtsVolume: (v: number) => void
}

export const useSpeechStore = create<SpeechState>()(
  persist(
    (set) => ({
      enabled: false,
      autoRead: true,
      ttsLanguage: 'sv',
      ttsVolume: 0.8,
      setEnabled: (v) => set({ enabled: v }),
      setAutoRead: (v) => set({ autoRead: v }),
      setTtsLanguage: (v) => set({ ttsLanguage: v }),
      setTtsVolume: (v) => set({ ttsVolume: v }),
    }),
    { name: 'grimoire-speech' },
  ),
)
