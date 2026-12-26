// Action suggestions come from the DM model, which also knows secrets. This
// filter only lets through suggestions built from words the player has seen.

const MAX_SUGGESTIONS = 3
const MAX_LENGTH = 90

/** Words that give something away unless the story already used them. */
const REVEALING = [
  'secret', 'hidden', 'trap', 'trapped', 'ambush', 'disguised', 'disguise', 'invisible', 'illusion',
  'traitor', 'spy', 'impostor', 'poisoned', 'poison', 'cursed', 'curse', 'undead', 'vampire', 'mimic',
]

const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []

export function parseSuggestions(raw: string): string[] {
  const block = raw.match(/```suggestions\s*\n([\s\S]*?)\n?```/)
  if (!block) return []
  try {
    const parsed: unknown = JSON.parse(block[1])
    return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === 'string') : []
  } catch {
    return []
  }
}

export function filterSuggestions(suggestions: string[], knownText: string): string[] {
  const known = new Set(words(knownText))
  const seen = new Set<string>()

  return suggestions
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => {
      if (s.length < 3 || s.length > MAX_LENGTH) return false
      const key = s.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)

      const tokens = s.match(/[\p{L}\p{N}']+/gu) ?? []
      return tokens.every((token, i) => {
        const lower = token.toLowerCase()
        const bare = lower.replace(/'s$/, '')
        const isKnown = known.has(lower) || known.has(bare)
        // A capital letter inside the sentence marks a name.
        const isName = i > 0 && /^\p{Lu}\p{L}/u.test(token)
        if (isName && !isKnown) return false
        if (REVEALING.includes(bare) && !isKnown) return false
        return true
      })
    })
    .slice(0, MAX_SUGGESTIONS)
}
