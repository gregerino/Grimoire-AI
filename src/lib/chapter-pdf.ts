import { parseDiceDisplay, toPlainText } from '@/lib/narrative'
import type { Tr } from '@/lib/i18n'

interface Chapter {
  title: string
  date: string
  summary: string | null
  messages: { role: 'user' | 'assistant'; content: string }[]
  characterName: string | null
}

export async function exportChapterPdf(chapter: Chapter, tr: Tr): Promise<void> {
  const { default: jsPDF } = await import('jspdf')
  const doc = new jsPDF()
  const pageWidth = doc.internal.pageSize.getWidth()
  const margin = 20
  const maxWidth = pageWidth - margin * 2
  let y = margin

  const write = (text: string, lineHeight: number) => {
    for (const line of doc.splitTextToSize(text, maxWidth) as string[]) {
      if (y > 280) {
        doc.addPage()
        y = margin
      }
      doc.text(line, margin, y)
      y += lineHeight
    }
  }

  doc.setFont('times', 'bold')
  doc.setFontSize(18)
  doc.text(chapter.title, pageWidth / 2, y, { align: 'center', maxWidth })
  y += 8
  doc.setFont('times', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(120)
  doc.text(chapter.date, pageWidth / 2, y, { align: 'center' })
  y += 6
  doc.setDrawColor(180)
  doc.line(margin, y, pageWidth - margin, y)
  y += 8

  doc.setTextColor(0)
  if (chapter.summary) {
    doc.setFontSize(12)
    write(toPlainText(chapter.summary), 5.5)
    y += 8
  }

  doc.setFontSize(10)
  for (const message of chapter.messages) {
    const roll = parseDiceDisplay(message.content)
    if (y > 270) {
      doc.addPage()
      y = margin
    }
    doc.setFont('times', 'bold')
    write(message.role === 'user' ? `${chapter.characterName || tr('Du', 'You')}:` : `${tr('Berättaren', 'Storyteller')}:`, 5)
    doc.setFont('times', 'normal')
    // The PDF font has no dice symbol.
    write(roll == null ? toPlainText(message.content) : `${tr('Slag', 'Roll')}: ${roll}`, 4.5)
    y += 4
  }

  doc.save(`${chapter.title.replace(/[^\p{L}\p{N} ]/gu, '').trim() || 'grimoire'}.pdf`)
}
