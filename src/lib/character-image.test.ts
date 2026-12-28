import { describe, expect, it, vi } from 'vitest'

vi.mock('./supabase', () => ({ supabase: {} }))
const { fittedSize } = await import('./character-image')

describe('fittedSize', () => {
  it('shrinks to the longest side and keeps the proportions', () => {
    expect(fittedSize(4000, 3000)).toEqual([768, 576])
    expect(fittedSize(3000, 4000)).toEqual([576, 768])
  })
  it('never enlarges, and never loses a side completely', () => {
    expect(fittedSize(200, 100)).toEqual([200, 100])
    expect(fittedSize(10000, 2)).toEqual([768, 1])
  })
})
