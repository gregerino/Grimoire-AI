// Passages in the story on the page: what is selected, and finding it again.
import { findSource, type Source } from './journal'

export interface Passage extends Source { quote: string; start: number; paragraph: string }

const MAX_QUOTE = 4000

/** Attributes for an element whose text can be quoted. */
export const quotable = (source: Pick<Source, 'kind' | 'sessionId' | 'messageId'>) => ({
  'data-quotable': source.kind, 'data-session': source.sessionId, ...(source.messageId && { 'data-message': source.messageId }),
})

const rootOf = (node: Node | null) => (node instanceof Element ? node : node?.parentElement)?.closest<HTMLElement>('[data-quotable]') ?? null

function passage(root: HTMLElement, quote: string, start: number): Passage {
  const text = root.textContent ?? ''
  const from = text.lastIndexOf('\n', start - 1) + 1
  const to = text.indexOf('\n', start)
  return {
    kind: root.dataset.quotable as Source['kind'], sessionId: root.dataset.session!, messageId: root.dataset.message ?? null,
    quote: quote.slice(0, MAX_QUOTE), start, paragraph: text.slice(from, to < 0 ? undefined : to),
  }
}

/** The marked words, when they stand in one single reply or chapter. */
export function selectedPassage(): { passage: Passage; rect: DOMRect } | null {
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  const root = rootOf(range.startContainer)
  if (!root || root !== rootOf(range.endContainer)) return null
  const raw = range.toString()
  const quote = raw.trim()
  if (!quote) return null
  const before = document.createRange()
  before.setStart(root, 0)
  before.setEnd(range.startContainer, range.startOffset)
  return { passage: passage(root, quote, before.toString().length + raw.indexOf(quote)), rect: range.getBoundingClientRect() }
}

/** Every paragraph as a passage, for choosing one without marking text. */
export function paragraphsOf(root: HTMLElement): Passage[] {
  const out: Passage[] = []
  let at = 0
  for (const line of (root.textContent ?? '').split('\n')) {
    const quote = line.trim()
    if (quote) out.push(passage(root, quote, at + line.indexOf(quote)))
    at += line.length + 1
  }
  return out
}

function rangeAt(root: HTMLElement, start: number, end: number): Range | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  let at = 0
  let started = false
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = node.textContent!.length
    if (!started && start < at + length) { range.setStart(node, start - at); started = true }
    if (started && end <= at + length) { range.setEnd(node, end - at); return range }
    at += length
  }
  return null
}

const MARK = 'journal-source'
export const clearMark = () => { if ('highlights' in CSS) CSS.highlights.delete(MARK) }

export type Shown = 'marked' | 'changed' | 'whole'

/** Brings a source into view and marks its words. Marks nothing if they are gone. */
export function showSource(root: HTMLElement, source: Source): Shown {
  clearMark()
  const spot = findSource(root.textContent ?? '', source)
  const range = spot.found ? rangeAt(root, spot.start, spot.end) : null
  if (range && 'highlights' in CSS) CSS.highlights.set(MARK, new Highlight(range))
  const box = range?.getBoundingClientRect()
  const scroller = root.closest<HTMLElement>('[data-scroller]')
  if (scroller) {
    const top = (box && box.height > 0 ? box : root.getBoundingClientRect()).top
    scroller.scrollTop += top - scroller.getBoundingClientRect().top - scroller.clientHeight / 4
  }
  return range ? 'marked' : source.quote || source.words ? 'changed' : 'whole'
}
