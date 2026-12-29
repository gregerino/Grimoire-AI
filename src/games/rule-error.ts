import type { Bilingual } from './types'

/** A rule said no. Shown to the player, with the page to read when there is one. */
export class RuleError extends Error {
  text: Bilingual
  page: number | null
  constructor(sv: string, en: string, page: number | null = null) {
    super(en)
    this.text = [sv, en]
    this.page = page
  }
}
