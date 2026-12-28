import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters'
import { extractText, getDocumentProxy } from 'unpdf'

export interface Chunk {
  content: string
  metadata: {
    page_start: number
    page_end: number
    chunk_index: number
    filename: string
  }
}

export async function parsePdfToChunks(
  buffer: Buffer,
  filename: string
): Promise<Chunk[]> {
  const pdf = await getDocumentProxy(new Uint8Array(buffer))
  const { text: pages } = await extractText(pdf, { mergePages: false })
  // Where each page begins, so an excerpt can say which page it came from.
  const starts: number[] = []
  let fullText = ''
  for (const page of pages) {
    starts.push(fullText.length)
    fullText += `${page}\n\n`
  }

  if (!fullText.trim()) {
    throw new Error('PDF contains no extractable text')
  }

  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: 1000,
    chunkOverlap: 200,
    separators: ['\n\n', '\n', '. ', ' ', ''],
  })

  const docs = await splitter.createDocuments([fullText])

  const pageAt = (position: number) => Math.max(1, starts.findLastIndex((start) => start <= position) + 1)
  let from = 0
  return docs.map((doc, i) => {
    const start = Math.max(0, fullText.indexOf(doc.pageContent, from))
    from = start + 1
    return {
      content: doc.pageContent,
      metadata: { page_start: pageAt(start), page_end: pageAt(start + doc.pageContent.length - 1), chunk_index: i, filename },
    }
  })
}
