import { useLayoutEffect } from 'react'
import { findGame, gameOrNull } from '@/games/registry'
import type { Campaign } from '@/types/database'

// The page's theme sits on <html>, so dialogs, menus and scrollbars follow it.
// A card can still carry a data-theme of its own.
const THEMES_KEY = 'grimoire-themes'
const FILTER_KEY = 'grimoire-game-filter'
export type GameFilter = 'all' | string

function read(key: string): string | null {
  try { return localStorage.getItem(key) } catch { return null }
}
function write(key: string, value: string) {
  try { localStorage.setItem(key, value) } catch { /* storage blocked: the page starts neutral */ }
}

function known(): Record<string, string> {
  try { return JSON.parse(read(THEMES_KEY) ?? '{}') as Record<string, string> } catch { return {} }
}
type Themed = Pick<Campaign, 'id' | 'system_id' | 'ruleset_version'>
export const themeOf = (campaign: Themed) => gameOrNull(campaign)?.theme ?? 'neutral'

/** Lets a direct link show the right colours before the campaign has loaded. */
export function rememberThemes(campaigns: Themed[]) {
  write(THEMES_KEY, JSON.stringify({ ...known(), ...Object.fromEntries(campaigns.map((c) => [c.id, themeOf(c)])) }))
}
export const rememberedTheme = (campaignId: string | undefined) => (campaignId && known()[campaignId]) || 'neutral'

/** What the campaign list shows. Has no effect on any campaign. */
export function savedFilter(): GameFilter {
  const value = read(FILTER_KEY)
  return value && findGame(value) ? value : 'all'
}
export const saveFilter = (filter: GameFilter) => write(FILTER_KEY, filter)
export const filterTheme = (filter: GameFilter) => findGame(filter)?.theme ?? 'neutral'

/** Called before the first paint. */
export function startTheme(path: string, search = '') {
  const campaign = path.match(/^\/campaign\/([^/]+)/)?.[1]
  const filter = new URLSearchParams(search).get('game')
  if (campaign) document.documentElement.dataset.theme = rememberedTheme(campaign)
  else if (path.startsWith('/dashboard')) document.documentElement.dataset.theme = filterTheme(filter ?? savedFilter())
  else if (path.startsWith('/rulebooks') || path.startsWith('/settings')) document.documentElement.dataset.theme = 'neutral'
}

export function usePageTheme(theme: string) {
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--color-midnight').trim() || '#101216')
  }, [theme])
}
/** The pages outside the app keep their own look. */
export function useLeaveTheme() {
  useLayoutEffect(() => () => { delete document.documentElement.dataset.theme }, [])
}
