// The sound of a die against a table, made here so that nothing is loaded.
import { useAudioStore } from '@/stores/audioStore'

let context: AudioContext | null = null
/** `force` is 1 for the first contact and less for the next. */
export function click(theme: string, force: number) {
  const { quietMode, sfxMuted, masterVolume, sfxVolume } = useAudioStore.getState()
  const volume = quietMode || sfxMuted ? 0 : masterVolume * sfxVolume
  if (volume <= 0 || typeof AudioContext === 'undefined') return
  try {
    context ??= new AudioContext()
    if (context.state === 'suspended') void context.resume()
    const field = theme === 'last-standing'
    const now = context.currentTime
    const out = context.createGain()
    out.gain.value = volume * force * 0.5
    out.connect(context.destination)
    const length = 0.05
    const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * length), context.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 6
    const noise = context.createBufferSource()
    noise.buffer = buffer
    const tone = context.createBiquadFilter()
    tone.type = 'bandpass'
    tone.frequency.value = (field ? 1500 : 2600) * (0.9 + Math.random() * 0.2)
    tone.Q.value = 1.4
    noise.connect(tone).connect(out)
    noise.start(now)
    // The table answers, low and short.
    const table = context.createOscillator()
    const fall = context.createGain()
    table.frequency.setValueAtTime(field ? 150 : 210, now)
    table.frequency.exponentialRampToValueAtTime(70, now + 0.07)
    fall.gain.setValueAtTime(0.5, now)
    fall.gain.exponentialRampToValueAtTime(0.001, now + 0.08)
    table.connect(fall).connect(out)
    table.start(now)
    table.stop(now + 0.09)
    table.onended = () => out.disconnect()
  } catch { /* no sound: the throw is still seen */ }
}
