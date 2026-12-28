import { beforeEach, describe, expect, it } from 'vitest'
import { filterTheme, rememberedTheme, rememberThemes, saveFilter, savedFilter, startTheme, themeOf } from './theme'

beforeEach(() => { localStorage.clear(); delete document.documentElement.dataset.theme })

describe('themes', () => {
  it('an unknown game is neutral, never D&D', () => {
    expect(themeOf({ id: 'x', system_id: 'space-opera', ruleset_version: '1' })).toBe('neutral')
    expect(filterTheme('space-opera')).toBe('neutral')
  })
  it('a direct link has the right theme before anything has loaded', () => {
    rememberThemes([{ id: 'ls', system_id: 'last-standing', ruleset_version: 'core-1' }])
    startTheme('/campaign/ls/play')
    expect(document.documentElement.dataset.theme).toBe('last-standing')
    startTheme('/campaign/never-seen/play')
    expect(document.documentElement.dataset.theme).toBe('neutral')
    expect(rememberedTheme(undefined)).toBe('neutral')
  })
  it('the address decides over the saved filter, and a bad value shows everything', () => {
    saveFilter('last-standing')
    startTheme('/dashboard', '?game=dnd')
    expect(document.documentElement.dataset.theme).toBe('dnd')
    startTheme('/dashboard')
    expect(document.documentElement.dataset.theme).toBe('last-standing')
    saveFilter('space-opera')
    expect(savedFilter()).toBe('all')
  })
})
