import { memo, useMemo, type KeyboardEvent, type MouseEvent } from 'react'
import { linkNames, type DiaryLink, type LinkIndex } from '@/lib/diary'

interface Props {
  text: string
  /** Names that lead somewhere. The words themselves are never changed. */
  names?: LinkIndex
  onOpenName?: (link: DiaryLink) => void
}

/** Memoized: a new object would make React replace the text, and with it what the player has marked. */
export const Markdown = memo(function Markdown({ text, names, onOpenName }: Props) {
  const linked = useMemo(() => withLinks(renderMarkdown(text), names), [text, names])
  // Only new when the result is: the same text with one more unrelated name is left alone.
  const html = useMemo(() => ({ __html: linked }), [linked])
  const open = (e: MouseEvent | KeyboardEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-name-id]')
    if (!el || !onOpenName) return
    e.preventDefault()
    el.focus({ preventScroll: true })
    onOpenName({ kind: el.dataset.nameKind as DiaryLink['kind'], id: el.dataset.nameId! })
  }
  return (
    <div
      // Words being marked are not a click.
      onClick={(e) => { if (window.getSelection()?.isCollapsed !== false) open(e) }}
      onKeyDown={(e) => { if (e.key === 'Enter') open(e) }}
      className="prose-dm whitespace-pre-wrap text-sm leading-relaxed"
      dangerouslySetInnerHTML={html}
    />
  )
}, (a, b) => a.text === b.text && a.names === b.names)

/** A span and not a button, so that words can still be marked across it. */
function withLinks(html: string, names?: LinkIndex): string {
  if (!names?.pattern) return html
  const root = document.createElement('template')
  root.innerHTML = html
  const walker = document.createTreeWalker(root.content, NodeFilter.SHOW_TEXT)
  const texts: Text[] = []
  while (walker.nextNode()) texts.push(walker.currentNode as Text)
  const linked = new Set<string>()
  for (const node of texts) {
    if (node.parentElement?.closest('a, code')) continue
    const parts = linkNames(node.data, names, linked)
    if (!parts.some((p) => p.link)) continue
    node.replaceWith(...parts.map((p) => {
      if (!p.link) return p.text
      const el = document.createElement('span')
      el.className = 'story-name focus-ring'
      el.tabIndex = 0
      el.setAttribute('role', 'link')
      el.dataset.nameKind = p.link.kind
      el.dataset.nameId = p.link.id
      el.textContent = p.text
      return el
    }))
  }
  return root.innerHTML
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function renderMarkdown(text: string): string {
  let result = escapeHtml(text)

  // Headers (### only within DM narrative context)
  result = result.replace(/^### (.+)$/gm, '<strong class="text-gold text-base block mt-3 mb-1">$1</strong>')
  result = result.replace(/^## (.+)$/gm, '<strong class="text-gold text-base block mt-3 mb-1">$1</strong>')

  // Bold + italic
  result = result.replace(/\*\*\*(.+?)\*\*\*/g, '<strong class="italic text-parchment">$1</strong>')
  // Bold
  result = result.replace(/\*\*(.+?)\*\*/g, '<strong class="text-parchment">$1</strong>')
  // Italic
  result = result.replace(/\*(.+?)\*/g, '<em class="text-gray-200">$1</em>')

  // Inline code (dice rolls, stats)
  result = result.replace(/`([^`]+)`/g, '<code class="rounded bg-navy px-1.5 py-0.5 text-xs font-mono text-gold">$1</code>')

  // Blockquotes (NPC speech, flavor text)
  result = result.replace(
    /^&gt; (.+)$/gm,
    '<div class="border-l-2 border-gold/30 pl-3 italic text-gray-300">$1</div>',
  )

  // Horizontal rules (scene breaks)
  result = result.replace(/^---$/gm, '<div class="my-4 border-t border-navy/60"></div>')

  // Unordered lists
  result = result.replace(/^- (.+)$/gm, '<div class="flex gap-2 ml-2"><span class="text-gold">•</span><span>$1</span></div>')

  // Semantic highlights (danger, clue) — DM marks the single most important
  // phrase in a beat. Closed pairs render as colored spans.
  result = result.replace(/\[danger\]([\s\S]*?)\[\/danger\]/g, '<span class="hl-danger">$1</span>')
  result = result.replace(/\[clue\]([\s\S]*?)\[\/clue\]/g, '<span class="hl-clue">$1</span>')
  // Any tag left over has no matching pair yet (mid-stream) — drop the
  // marker but keep the text plain until the closing tag arrives.
  result = result.replace(/\[\/?(?:danger|clue)\]/g, '')

  return result
}
