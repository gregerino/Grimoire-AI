import { useState, useEffect, useCallback } from 'react'
import { BookOpen, Trash2, Loader2, CheckCircle, AlertCircle, RefreshCw, Upload, FileText, X } from 'lucide-react'
import { GAMES } from '@/games/registry'
import { ApiError, listRulebooks, deleteRulebook, sortRulebook, uploadRulebook } from '@/lib/api'
import { say, toFantasyError } from '@/lib/errors'
import type { BookKind, Rulebook } from '@/types/database'
import { useTr } from '@/lib/i18n'

interface RulebookLibraryProps {
  userId: string
}

const statusConfig = {
  processing: { icon: Loader2, label: ['Läses in', 'Processing'], className: 'text-yellow-400 animate-spin' },
  indexed: { icon: CheckCircle, label: ['Klar', 'Ready'], className: 'text-green-400' },
  error: { icon: AlertCircle, label: ['Kunde inte läsas', 'Could not be read'], className: 'text-red-400' },
} satisfies Record<string, { icon: typeof Loader2; label: [string, string]; className: string }>

const KINDS: Record<BookKind, [sv: string, en: string]> = { rules: ['Regler', 'Rules'], adventure: ['Äventyr', 'Adventure'], house_rules: ['Husregler', 'House rules'] }
const select = 'min-h-10 rounded-md border border-navy bg-midnight px-2 text-sm text-parchment focus-ring'

export function RulebookLibrary({ userId }: RulebookLibraryProps) {
  const tr = useTr()
  const [rulebooks, setRulebooks] = useState<Rulebook[]>([])
  const [loading, setLoading] = useState(true)
  const [isDragging, setIsDragging] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [newBook, setNewBook] = useState<{ system_id: string; kind: BookKind }>({ system_id: '', kind: 'rules' })

  const fetchRulebooks = useCallback(async () => {
    try {
      const { rulebooks: data } = await listRulebooks(userId)
      setRulebooks(data)
    } catch (err) {
      console.error('Failed to fetch rulebooks:', err)
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => {
    fetchRulebooks()
  }, [fetchRulebooks])

  useEffect(() => {
    const hasProcessing = rulebooks.some((r) => r.status === 'processing')
    if (!hasProcessing) return
    const interval = setInterval(fetchRulebooks, 3000)
    return () => clearInterval(interval)
  }, [rulebooks, fetchRulebooks])

  const handleDelete = async (rulebookId: string) => {
    try {
      await deleteRulebook(rulebookId)
      setRulebooks((prev) => prev.filter((r) => r.id !== rulebookId))
    } catch (err) {
      console.error('Failed to delete rulebook:', err)
    }
  }

  const sort = async (book: Rulebook, change: { system_id?: string | null; kind?: BookKind }) => {
    setError(null)
    const next = { system_id: book.system_id ?? null, kind: book.kind ?? 'rules', ...change }
    try {
      // The rules version follows the game.
      await sortRulebook(book.id, { ...next, ruleset_version: GAMES.find((g) => g.id === next.system_id)?.rulesets[0].id ?? null })
      setRulebooks((prev) => prev.map((r) => (r.id === book.id ? { ...r, ...next } : r)))
    } catch (err) {
      setError(err instanceof ApiError && err.status === 503 ? tr('Boken kunde inte sorteras. Databasen saknar migration 019.', 'The book could not be sorted. The database lacks migration 019.') : toFantasyError(err))
    }
  }

  const handleUpload = async () => {
    if (!selectedFile) return
    setUploading(true)
    setError(null)
    try {
      await uploadRulebook(selectedFile, userId, { system_id: newBook.system_id, kind: newBook.kind, ruleset_version: GAMES.find((g) => g.id === newBook.system_id)?.rulesets[0].id })
      setSelectedFile(null)
      fetchRulebooks()
    } catch (err) {
      console.error('Rulebook upload failed:', err)
      setError(toFantasyError(err))
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-parchment">{tr('Regelböcker', 'Rulebooks')}</h1>
        <p className="mt-1 text-sm text-gray-500">
          {tr('Ladda upp en bok en gång, så används den i alla kampanjer i samma spel. Böckerna är privata.', 'Upload a book once and it is used in every campaign of the same game. The books are private.')}
        </p>
      </div>

      <div className="rounded-xl border border-navy bg-dark-navy p-6 space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-parchment">{tr('Uppladdade regelböcker', 'Uploaded rulebooks')}</h2>
          <button
            onClick={fetchRulebooks}
            className="rounded p-1.5 text-gray-500 hover:bg-navy hover:text-parchment transition-colors focus-ring"
            aria-label={tr('Uppdatera listan', 'Refresh the list')}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Upload area */}
        <div className="space-y-4">
          <div
            onDragOver={(e) => { e.preventDefault(); setIsDragging(true) }}
            onDragLeave={(e) => { e.preventDefault(); setIsDragging(false) }}
            onDrop={(e) => {
              e.preventDefault()
              setIsDragging(false)
              setError(null)
              const file = e.dataTransfer.files[0]
              if (file?.type === 'application/pdf') {
                setSelectedFile(file)
              } else {
                setError(say('pdfCorrupt'))
              }
            }}
            className={`relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 transition-colors ${
              isDragging ? 'border-gold bg-gold/5' : 'border-gray-700 hover:border-gray-600'
            }`}
          >
            <Upload className={`mb-3 h-8 w-8 ${isDragging ? 'text-gold' : 'text-gray-500'}`} />
            <p className="mb-1 text-sm font-medium text-parchment">
              {tr('Dra en regelbok hit', 'Drag a rulebook PDF here')}
            </p>
            <p className="mb-3 text-xs text-gray-500">{tr('PDF med text. Skannade sidor utan text kan inte sökas.', 'PDF with text. Scanned pages without text cannot be searched.')}</p>
            <input
              type="file"
              accept=".pdf"
              aria-label={tr('Välj regelbok att ladda upp', 'Choose a rulebook to upload')}
              onChange={(e) => {
                setError(null)
                const file = e.target.files?.[0]
                if (file) setSelectedFile(file)
              }}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
          </div>

          {selectedFile && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-navy bg-dark-navy p-3">
              <div className="flex items-center gap-3">
                <FileText className="h-5 w-5 text-gold" />
                <div>
                  <p className="text-sm font-medium text-parchment">{selectedFile.name}</p>
                  <p className="text-xs text-gray-500">
                    {(selectedFile.size / 1024 / 1024).toFixed(1)} MB
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select className={select} aria-label={tr('Spel', 'Game')} value={newBook.system_id} onChange={(e) => setNewBook({ ...newBook, system_id: e.target.value })}>
                  <option value="">{tr('Välj spel', 'Choose game')}</option>
                  {GAMES.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
                <select className={select} aria-label={tr('Sorts bok', 'Kind of book')} value={newBook.kind} onChange={(e) => setNewBook({ ...newBook, kind: e.target.value as BookKind })}>
                  {(Object.keys(KINDS) as BookKind[]).map((k) => <option key={k} value={k}>{tr(...KINDS[k])}</option>)}
                </select>
                <button
                  onClick={() => setSelectedFile(null)}
                  className="rounded p-1 text-gray-500 hover:bg-navy hover:text-parchment transition-colors focus-ring"
                  aria-label={tr('Ta bort vald fil', 'Remove the chosen file')}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  onClick={handleUpload}
                  disabled={uploading || !newBook.system_id}
                  className="rounded-lg bg-gold px-4 py-1.5 text-sm font-medium text-dark-navy hover:bg-gold-light transition-colors disabled:opacity-50"
                >
                  {uploading ? tr('Laddar upp', 'Uploading') : tr('Ladda upp', 'Upload')}
                </button>
              </div>
            </div>
          )}

          {error && <p role="alert" className="text-sm text-blood-light">{error}</p>}
        </div>

        {/* Rulebook list */}
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-gray-500" />
          </div>
        ) : rulebooks.length === 0 ? (
          <p className="py-4 text-center text-sm text-gray-500">
            {tr('Inga regelböcker än.', 'No rulebooks yet.')}
          </p>
        ) : (
          <div className="space-y-2">
            {rulebooks.map((rulebook) => {
              const status = statusConfig[rulebook.status]
              const StatusIcon = status.icon

              return (
                <div
                  key={rulebook.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-navy bg-midnight p-3"
                >
                  <div className="flex min-w-0 flex-1 basis-56 items-center gap-3">
                    <BookOpen className="h-5 w-5 text-gold" />
                    <div>
                      <p className="text-sm font-medium text-parchment">{rulebook.filename}</p>
                      <div className="flex items-center gap-1.5">
                        <StatusIcon className={`h-3 w-3 ${status.className}`} />
                        <span className="text-xs text-gray-500">{tr(...status.label)}{rulebook.system_id === null && ` · ${tr('Inget spel valt. Används bara i äldre kampanjer.', 'No game chosen. Only used in older campaigns.')}`}</span>
                      </div>
                    </div>
                  </div>
                  {rulebook.system_id !== undefined && (
                    <span className="flex flex-wrap gap-2">
                      <select className={select} aria-label={`${tr('Spel för', 'Game for')} ${rulebook.filename}`} value={rulebook.system_id ?? ''} onChange={(e) => void sort(rulebook, { system_id: e.target.value || null })}>
                        <option value="">{tr('Välj spel', 'Choose game')}</option>
                        {GAMES.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                      </select>
                      <select className={select} aria-label={`${tr('Sorts bok för', 'Kind of book for')} ${rulebook.filename}`} value={rulebook.kind ?? 'rules'} onChange={(e) => void sort(rulebook, { kind: e.target.value as BookKind })}>
                        {(Object.keys(KINDS) as BookKind[]).map((k) => <option key={k} value={k}>{tr(...KINDS[k])}</option>)}
                      </select>
                    </span>
                  )}
                  <button
                    onClick={() => handleDelete(rulebook.id)}
                    className="rounded p-1.5 text-gray-500 hover:bg-navy hover:text-red-400 transition-colors focus-ring"
                    aria-label={`${tr('Ta bort', 'Delete')} ${rulebook.filename}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
