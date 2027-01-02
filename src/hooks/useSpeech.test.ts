import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useSpeech } from './useSpeech'
import { useSpeechStore } from '@/stores/speechStore'

vi.mock('@/lib/api', () => ({
  fetchTtsAudio: vi.fn(() =>
    Promise.resolve(new Blob(['fake-audio'], { type: 'audio/mpeg' })),
  ),
}))

const mockPlay = vi.fn(() => Promise.resolve())
const mockPause = vi.fn()

beforeEach(() => {
  mockPlay.mockClear()
  mockPause.mockClear()

  vi.stubGlobal(
    'Audio',
    class MockAudio {
      onended: (() => void) | null = null
      onerror: (() => void) | null = null
      play = () => {
        mockPlay()
        setTimeout(() => this.onended?.(), 0)
        return Promise.resolve()
      }
      pause = mockPause
    },
  )

  vi.stubGlobal('URL', {
    createObjectURL: vi.fn(() => 'blob:mock-url'),
    revokeObjectURL: vi.fn(),
  })

  useSpeechStore.getState().setEnabled(true)
})

describe('useSpeech', () => {
  it('reports supported as true', () => {
    const { result } = renderHook(() => useSpeech())
    expect(result.current.supported).toBe(true)
  })

  it('does not speak when disabled', () => {
    useSpeechStore.getState().setEnabled(false)
    const { result } = renderHook(() => useSpeech())
    act(() => result.current.speakPlain('hello'))
    expect(mockPlay).not.toHaveBeenCalled()
  })

  it('fetches TTS audio and plays it', async () => {
    const { fetchTtsAudio } = await import('@/lib/api')
    const { result } = renderHook(() => useSpeech())
    await act(async () => {
      result.current.speakPlain('Du går in i grottan.')
      await new Promise((r) => setTimeout(r, 10))
    })
    expect(fetchTtsAudio).toHaveBeenCalledWith('Du går in i grottan.', 'narrator', null)
    expect(mockPlay).toHaveBeenCalled()
  })

  it('uses correct speaker for villain', async () => {
    const { fetchTtsAudio } = await import('@/lib/api')
    const { result } = renderHook(() => useSpeech())
    await act(async () => {
      result.current.speakPlain('Jag ska krossa dig!', 'villain')
      await new Promise((r) => setTimeout(r, 10))
    })
    expect(fetchTtsAudio).toHaveBeenCalledWith('Jag ska krossa dig!', 'villain', null)
  })

  it('reads the narrator with the voice of the game, also when it is known later', async () => {
    const voice = { current: null as string | null }
    const { fetchTtsAudio } = await import('@/lib/api')
    const { result } = renderHook(() => useSpeech(voice))
    voice.current = 'custom-voice-123'
    await act(async () => {
      result.current.speakPlain('Test')
      await new Promise((r) => setTimeout(r, 10))
    })
    expect(fetchTtsAudio).toHaveBeenCalledWith('Test', 'narrator', 'custom-voice-123')
  })

  it('does not use the narrator voice for other speakers', async () => {
    const voice = { current: 'custom-voice-123' }
    const { fetchTtsAudio } = await import('@/lib/api')
    const { result } = renderHook(() => useSpeech(voice))
    await act(async () => {
      result.current.speakPlain('Test', 'villain')
      await new Promise((r) => setTimeout(r, 10))
    })
    expect(fetchTtsAudio).toHaveBeenCalledWith('Test', 'villain', null)
  })

  it('enqueues sentences for streaming TTS', async () => {
    const { fetchTtsAudio } = await import('@/lib/api')
    const before = (fetchTtsAudio as ReturnType<typeof vi.fn>).mock.calls.length
    const { result } = renderHook(() => useSpeech())
    await act(async () => {
      result.current.enqueueSentence('Första meningen.')
      result.current.enqueueSentence('Andra meningen.')
      await new Promise((r) => setTimeout(r, 10))
    })
    expect((fetchTtsAudio as ReturnType<typeof vi.fn>).mock.calls.length - before).toBe(2)
  })

  it('stops playback and clears queue', async () => {
    const { result } = renderHook(() => useSpeech())
    await act(async () => {
      result.current.speakPlain('Test')
      await new Promise((r) => setTimeout(r, 10))
    })
    act(() => result.current.stop())
    expect(result.current.speaking).toBe(false)
  })

  describe('on a phone that only lets a pressed player make sound', () => {
    const wait = (ms = 10) => new Promise((r) => setTimeout(r, ms))
    const press = () => window.dispatchEvent(new Event('click'))
    let pressed = false
    let players: { src: string; allowed: boolean }[] = []
    let heard: string[] = []

    beforeEach(() => {
      pressed = false
      players = []
      heard = []
      let n = 0
      vi.stubGlobal('URL', { createObjectURL: vi.fn(() => `blob:${++n}`), revokeObjectURL: vi.fn() })
      vi.stubGlobal('Audio', class {
        src = ''
        volume = 1
        allowed = false
        onended: (() => void) | null = null
        onerror: (() => void) | null = null
        constructor() { players.push(this) }
        play = () => {
          if (pressed) this.allowed = true
          if (!this.allowed) return Promise.reject(new DOMException('not now', 'NotAllowedError'))
          if (this.src.startsWith('blob:')) { heard.push(this.src); setTimeout(() => this.onended?.(), 0) }
          return Promise.resolve()
        }
        pause = mockPause
      })
      window.addEventListener('click', () => { pressed = true; queueMicrotask(() => { pressed = false }) }, { capture: true, once: true })
    })

    it('reads every sentence through the player that was pressed', async () => {
      const { result } = renderHook(() => useSpeech())
      act(press)
      await act(async () => {
        await wait()
        result.current.enqueueSentence('Ett.')
        result.current.enqueueSentence('Två.')
        await wait(30)
      })
      expect(heard).toEqual(['blob:1', 'blob:2'])
      expect(players).toHaveLength(1)
      expect(result.current.problem).toBeNull()
    })

    it('says so when sound is blocked, and reads the same sentence at the next press', async () => {
      const { result } = renderHook(() => useSpeech())
      await act(async () => { result.current.enqueueSentence('Ett.'); await wait() })
      expect(result.current.problem).toBe('blocked')
      expect(heard).toEqual([])
      await act(async () => { press(); await wait() })
      expect(heard).toEqual(['blob:1'])
      expect(result.current.problem).toBeNull()
    })

    it('makes no sound at a press while the voice is off', () => {
      useSpeechStore.getState().setEnabled(false)
      renderHook(() => useSpeech())
      act(press)
      expect(players.some((p) => p.allowed)).toBe(false)
    })
  })

  describe('when the voice does not work', () => {
    const wait = (ms = 10) => new Promise((r) => setTimeout(r, ms))

    it('stops asking when the credits are used up, and tries again next turn', async () => {
      const fetchTtsAudio = vi.mocked((await import('@/lib/api')).fetchTtsAudio)
      fetchTtsAudio.mockClear()
      fetchTtsAudio.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'voice_credits' }))
      const { result } = renderHook(() => useSpeech())
      await act(async () => {
        result.current.enqueueSentence('Ett.')
        result.current.enqueueSentence('Två.')
        await wait()
        result.current.enqueueSentence('Tre.')
        await wait()
      })
      expect(result.current.problem).toBe('credits')
      expect(result.current.speaking).toBe(false)
      expect(fetchTtsAudio).toHaveBeenCalledTimes(1)
      await act(async () => { result.current.resetStopped(); result.current.enqueueSentence('Fyra.'); await wait() })
      expect(result.current.problem).toBeNull()
      expect(mockPlay).toHaveBeenCalledTimes(1)
    })

    it('tells about a sentence that failed but goes on with the next', async () => {
      const fetchTtsAudio = vi.mocked((await import('@/lib/api')).fetchTtsAudio)
      fetchTtsAudio.mockRejectedValueOnce(new Error('x'))
      const { result } = renderHook(() => useSpeech())
      await act(async () => { result.current.enqueueSentence('Ett.'); await wait() })
      expect(result.current.problem).toBe('failed')
      act(() => result.current.dismissProblem())
      expect(result.current.problem).toBeNull()
      await act(async () => { result.current.enqueueSentence('Två.'); await wait() })
      expect(mockPlay).toHaveBeenCalledTimes(1)
    })

    it('never plays a sentence from the turn before', async () => {
      const fetchTtsAudio = vi.mocked((await import('@/lib/api')).fetchTtsAudio)
      let late: (b: Blob) => void = () => {}
      fetchTtsAudio.mockReturnValueOnce(new Promise((r) => { late = r }))
      const { result } = renderHook(() => useSpeech())
      await act(async () => {
        result.current.enqueueSentence('Gammal.')
        result.current.stop()
        result.current.resetStopped()
        late(new Blob(['old']))
        await wait()
      })
      expect(mockPlay).not.toHaveBeenCalled()
    })
  })
})
