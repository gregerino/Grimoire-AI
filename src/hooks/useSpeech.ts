import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { useSpeechStore, type VoiceProfileKey } from '@/stores/speechStore'
import { fetchTtsAudio } from '@/lib/api'
import { speechProblemOf, type SpeechProblem } from '@/lib/speech-problem'

interface SpeechSegment {
  speaker: VoiceProfileKey
  text: string
}

interface QueueItem {
  text: string
  speaker: VoiceProfileKey
  voiceId: string | null
  prefetched?: Promise<Blob>
}

/** A moment of silence, as a sound file. */
const SILENCE = `data:audio/wav;base64,${btoa(`RIFF\xb4\x01\0\0WAVEfmt \x10\0\0\0\x01\0\x01\0\x40\x1f\0\0\x40\x1f\0\0\x01\0\x08\0data\x90\x01\0\0${'\x80'.repeat(400)}`)}`
const PRESSES = ['click', 'touchend', 'keydown'] as const

/** `narratorVoice` holds the voice of the current game. It is a ref because the game is known after the first render. */
export function useSpeech(narratorVoice?: RefObject<string | null>) {
  const [speaking, setSpeaking] = useState(false)
  const [paused, setPaused] = useState(false)
  const [problem, setProblem] = useState<SpeechProblem | null>(null)
  const queueRef = useRef<QueueItem[]>([])
  const activeRef = useRef(false)
  // One player for everything that is read. A phone only lets a player make
  // sound on its own after it has been started by a press, so a new one for
  // each sentence would be silent.
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const unlockedRef = useRef(false)
  const objectUrlRef = useRef<string | null>(null)
  const stoppedRef = useRef(false)
  /** Changes when the reading is stopped, so an old sentence that arrives late is not played. */
  const runRef = useRef(0)
  /** Starts the sentence that the browser refused to play. */
  const blockedRef = useRef<(() => void) | null>(null)

  const player = () => (audioRef.current ??= new Audio())

  const cleanup = useCallback(() => {
    blockedRef.current = null
    if (audioRef.current) {
      audioRef.current.onended = null
      audioRef.current.onerror = null
      audioRef.current.pause()
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current)
      objectUrlRef.current = null
    }
  }, [])

  useEffect(() => {
    // On the window, so a button that turns the voice on has already done so.
    const onPress = () => {
      if (!useSpeechStore.getState().enabled) return
      if (blockedRef.current) return blockedRef.current()
      if (unlockedRef.current || objectUrlRef.current) return
      const audio = player()
      audio.src = SILENCE
      audio.play().then(() => { unlockedRef.current = true }, (err: Error) => {
        // Cut off by the first sentence: the press still counted.
        if (err.name === 'AbortError') unlockedRef.current = true
      })
    }
    for (const type of PRESSES) window.addEventListener(type, onPress)
    return () => { for (const type of PRESSES) window.removeEventListener(type, onPress) }
  }, [])

  const prefetchNext = () => {
    const next = queueRef.current[0]
    if (next && !next.prefetched) {
      next.prefetched = fetchTtsAudio(next.text, next.speaker, next.voiceId)
      // Dealt with when its turn comes, if it does.
      next.prefetched.catch(() => {})
    }
  }

  /** Resolves when the sound has ended, and waits for a press if the browser asks for one. */
  const playToEnd = useCallback((url: string) => new Promise<void>((resolve, reject) => {
    const audio = player()
    const start = () => {
      blockedRef.current = null
      audio.play().then(() => setProblem(null), (err: Error) => {
        if (objectUrlRef.current !== url || err.name === 'AbortError') return
        if (speechProblemOf(err) !== 'blocked') return reject(err)
        blockedRef.current = start
        setProblem('blocked')
      })
    }
    audio.onended = () => resolve()
    audio.onerror = () => reject(new Error('The sound could not be played'))
    audio.src = url
    audio.volume = useSpeechStore.getState().ttsVolume
    start()
  }), [])

  const processQueue = useCallback(async () => {
    if (activeRef.current || stoppedRef.current) return
    const item = queueRef.current.shift()
    if (!item) {
      setSpeaking(false)
      return
    }

    const run = runRef.current
    activeRef.current = true
    setSpeaking(true)
    setPaused(false)

    try {
      const blob = await (item.prefetched || fetchTtsAudio(item.text, item.speaker, item.voiceId))
      if (run !== runRef.current) return

      // Start fetching the next chunk while this one plays
      prefetchNext()

      const url = URL.createObjectURL(blob)
      objectUrlRef.current = url
      await playToEnd(url)
    } catch (err) {
      if (run !== runRef.current) return
      console.warn('Could not read a sentence aloud:', (err as Error).message)
      const why = speechProblemOf(err)
      setProblem(why)
      if (why === 'credits') {
        // The rest would fail too. The next turn tries again.
        queueRef.current = []
        stoppedRef.current = true
        setSpeaking(false)
      }
    }
    cleanup()
    activeRef.current = false
    void processQueue()
  }, [cleanup, playToEnd])

  const enqueue = useCallback(
    (text: string, speaker: VoiceProfileKey = 'narrator') => {
      const { enabled } = useSpeechStore.getState()
      if (!enabled || !text.trim()) return
      const voiceId = speaker === 'narrator' ? narratorVoice?.current ?? null : null
      queueRef.current.push({ text, speaker, voiceId })
      if (!activeRef.current) processQueue()
    },
    [processQueue, narratorVoice],
  )

  const speak = useCallback(
    (segments: SpeechSegment[]) => {
      const { enabled } = useSpeechStore.getState()
      if (!enabled) return
      runRef.current++
      cleanup()
      setProblem(null)
      activeRef.current = false
      stoppedRef.current = false
      queueRef.current = []
      for (const seg of segments) {
        enqueue(seg.text, seg.speaker)
      }
    },
    [enqueue, cleanup],
  )

  const speakPlain = useCallback(
    (text: string, speaker: VoiceProfileKey = 'narrator') => {
      speak([{ speaker, text }])
    },
    [speak],
  )

  const enqueueSentence = useCallback(
    (text: string, speaker: VoiceProfileKey = 'narrator') => {
      if (stoppedRef.current) return
      enqueue(text, speaker)
    },
    [enqueue],
  )

  const resetStopped = useCallback(() => {
    stoppedRef.current = false
    setProblem(null)
  }, [])

  const stop = useCallback(() => {
    stoppedRef.current = true
    runRef.current++
    cleanup()
    setProblem(null)
    queueRef.current = []
    activeRef.current = false
    setSpeaking(false)
    setPaused(false)
  }, [cleanup])

  const pause = useCallback(() => {
    audioRef.current?.pause()
    setPaused(true)
  }, [])

  const resume = useCallback(() => {
    audioRef.current?.play().catch(() => {})
    setPaused(false)
  }, [])

  const dismissProblem = useCallback(() => setProblem(null), [])

  return { problem, dismissProblem, speak, speakPlain, enqueueSentence, stop, pause, resume, resetStopped, speaking, paused, supported: true }
}
