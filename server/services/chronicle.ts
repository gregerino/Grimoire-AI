export interface Chronicle {
  title: string
  summary: string
  recap: string | null
  question: string | null
}

/** Splits the model's answer into the diary entry and the "last time" lines. */
export function parseChronicle(raw: string): Chronicle {
  const line = (label: string) => {
    const match = raw.match(new RegExp(`^\\**${label}:\\**\\s*(.+)$`, 'mi'))
    return match?.[1].replace(/\*+/g, '').trim() || null
  }
  return {
    title: line('TITLE')?.replace(/^["']|["']$/g, '') ?? 'Untitled Session',
    recap: line('RECAP'),
    question: line('QUESTION'),
    summary: raw.replace(/^\**(?:TITLE|RECAP|QUESTION):.*$/gim, '').trim(),
  }
}
