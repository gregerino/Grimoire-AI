import { describe, expect, it } from 'vitest'
import { toPersonality } from './character-parser.js'

describe('toPersonality', () => {
  it('keeps only what the player has filled in', () => {
    expect(toPersonality({ traits: ' Curious ', ideals: '', bonds: null, flaws: undefined })).toEqual({ traits: 'Curious' })
  })
  it('is absent when the sheet says nothing', () => {
    expect(toPersonality({ traits: ' ', ideals: null, bonds: null, flaws: null })).toBeUndefined()
  })
})
