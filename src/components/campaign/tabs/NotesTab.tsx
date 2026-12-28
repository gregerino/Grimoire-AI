import { useState, useEffect, useRef, useCallback } from 'react'
import { Save, CheckCircle, Lock } from 'lucide-react'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import Highlight from '@tiptap/extension-highlight'
import { supabase } from '@/lib/supabase'
import { useTr } from '@/lib/i18n'

interface NotesTabProps {
  campaignId: string
  compact?: boolean
}

export function NotesTab({ campaignId, compact }: NotesTabProps) {
  const tr = useTr()
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [failed, setFailed] = useState(false)
  const [unread, setUnread] = useState(false)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastSavedRef = useRef('')
  const contentRef = useRef('')

  const persist = useCallback(async (html: string) => {
    if (html === lastSavedRef.current) return
    setSaving(true)
    setFailed(false)
    const { error } = await supabase
      .from('campaigns')
      .update({ player_notes: html, updated_at: new Date().toISOString() })
      .eq('id', campaignId)
    setSaving(false)
    // The words stay in the editor, and the next change or a click tries again.
    if (error) return setFailed(true)
    lastSavedRef.current = html
    setSaved(true)
    setTimeout(() => setSaved(false), 1500)
  }, [campaignId])

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
      }),
      Placeholder.configure({
        placeholder: tr('Skriv namn, ledtrådar och planer här', 'Write names, clues and plans here'),
      }),
      Highlight.configure({ multicolor: true }),
    ],
    editorProps: {
      attributes: {
        class: 'prose-notes outline-none min-h-[300px] px-4 py-3',
      },
    },
    onUpdate: ({ editor: e }) => {
      const html = e.getHTML()
      contentRef.current = html
      setSaved(false)
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
      saveTimerRef.current = setTimeout(() => persist(html), 1000)
    },
  })

  useEffect(() => {
    supabase
      .from('campaigns')
      .select('player_notes')
      .eq('id', campaignId)
      .single()
      .then(({ data, error }) => {
        // An empty editor here would write over what is saved.
        if (error) return setUnread(true)
        const text = (data?.player_notes as string) ?? ''
        lastSavedRef.current = text
        contentRef.current = text
        if (editor && text) {
          editor.commands.setContent(text)
        }
        setLoaded(true)
      })
  }, [campaignId, editor])

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    }
  }, [])

  useEffect(() => {
    return () => {
      if (contentRef.current !== lastSavedRef.current) {
        void supabase
          .from('campaigns')
          .update({ player_notes: contentRef.current, updated_at: new Date().toISOString() })
          .eq('id', campaignId)
          .then(() => {})
      }
    }
  }, [campaignId])

  if (unread) return <p role="alert" className="text-base text-parchment-dark">{tr('Den fria sidan kunde inte hämtas. Den finns kvar. Ladda om sidan för att försöka igen.', 'The free page could not be loaded. It is still there. Reload the page to try again.')}</p>
  if (!loaded || !editor) return null

  return (
    <div className={compact ? 'flex h-full flex-col' : 'space-y-3'}>
      <div className="flex items-center justify-between">
        <h2 className={compact ? 'text-sm font-semibold text-parchment' : 'text-lg font-semibold text-parchment font-display'}>
          {tr('Fri sida', 'Free page')}
        </h2>
        <div role="status" className="flex items-center gap-1.5 text-sm text-gray-500">
          {!saving && !saved && !failed && <><Lock className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" /><span>{tr('Bara jag', 'Only me')}</span></>}
          {failed && <button onClick={() => void persist(contentRef.current)} className="rounded-sm text-blood-light underline underline-offset-4 focus-ring">{tr('Kunde inte spara, försök igen', 'Could not save, try again')}</button>}
          {saving && (
            <>
              <Save className="h-3 w-3 animate-pulse" />
              <span>{tr('Sparar', 'Saving')}</span>
            </>
          )}
          {saved && (
            <>
              <CheckCircle className="h-3 w-3 text-green-400" />
              <span className="text-green-400">{tr('Sparad', 'Saved')}</span>
            </>
          )}
        </div>
      </div>

      {/* Toolbar */}
      <NotesToolbar editor={editor} />

      {/* Editor */}
      <div className="flex-1 rounded-lg border border-navy bg-midnight overflow-y-auto transition-colors focus-within:border-gold/40 focus-within:ring-1 focus-within:ring-gold/20">
        <EditorContent editor={editor} />
      </div>
    </div>
  )
}

function NotesToolbar({ editor }: { editor: ReturnType<typeof useEditor> }) {
  const tr = useTr()
  if (!editor) return null

  const btn = (active: boolean) =>
    `rounded px-2 py-1 text-xs transition-colors ${
      active ? 'bg-gold/20 text-gold' : 'text-gray-500 hover:bg-navy hover:text-gray-300'
    }`

  return (
    <div className="flex flex-wrap items-center gap-0.5 rounded-lg border border-navy bg-dark-navy/50 p-1">
      <button onClick={() => editor.chain().focus().toggleBold().run()} className={btn(editor.isActive('bold'))} title={tr('Fet', 'Bold')}>
        <strong>B</strong>
      </button>
      <button onClick={() => editor.chain().focus().toggleItalic().run()} className={btn(editor.isActive('italic'))} title={tr('Kursiv', 'Italic')}>
        <em>I</em>
      </button>
      <button onClick={() => editor.chain().focus().toggleUnderline().run()} className={btn(editor.isActive('underline'))} title={tr('Understruken', 'Underline')}>
        <span className="underline">U</span>
      </button>
      <button onClick={() => editor.chain().focus().toggleHighlight().run()} className={btn(editor.isActive('highlight'))} title={tr('Markera', 'Highlight')}>
        <span className="bg-gold/25 px-0.5 text-parchment rounded">H</span>
      </button>

      <div className="mx-1 h-4 w-px bg-navy" />

      <button onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} className={btn(editor.isActive('heading', { level: 2 }))} title={tr('Rubrik', 'Heading')}>
        H2
      </button>
      <button onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} className={btn(editor.isActive('heading', { level: 3 }))} title={tr('Underrubrik', 'Subheading')}>
        H3
      </button>

      <div className="mx-1 h-4 w-px bg-navy" />

      <button onClick={() => editor.chain().focus().toggleBulletList().run()} className={btn(editor.isActive('bulletList'))} title={tr('Punktlista', 'Bullet list')}>
        •
      </button>
      <button onClick={() => editor.chain().focus().toggleOrderedList().run()} className={btn(editor.isActive('orderedList'))} title={tr('Numrerad lista', 'Numbered list')}>
        1.
      </button>
      <button onClick={() => editor.chain().focus().toggleBlockquote().run()} className={btn(editor.isActive('blockquote'))} title={tr('Citat', 'Quote')}>
        &ldquo;
      </button>

      <div className="mx-1 h-4 w-px bg-navy" />

      <button onClick={() => editor.chain().focus().setHorizontalRule().run()} className={btn(false)} title={tr('Avdelare', 'Divider')}>
        —
      </button>
    </div>
  )
}
