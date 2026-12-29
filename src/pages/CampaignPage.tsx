import { Suspense, useState, useEffect, useCallback } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { Play, ArrowLeft, User, Swords, ScrollText, Package, FileText, Pencil, Trash2, BookOpen, Brain, Shield, StickyNote, HelpCircle, Target, Users, type LucideIcon } from 'lucide-react'
import { useAuthStore } from '@/stores/authStore'
import { useCampaignStore } from '@/stores/campaignStore'
import { supabase } from '@/lib/supabase'
import { GoalsTab } from '@/components/campaign/tabs/GoalsTab'
import { OverviewTab } from '@/components/campaign/tabs/OverviewTab'
import { NpcTab } from '@/components/campaign/tabs/NpcTab'
import { SidekickTab } from '@/components/campaign/tabs/SidekickTab'
import { QuestTab } from '@/components/campaign/tabs/QuestTab'
import { InventoryTab } from '@/components/campaign/tabs/InventoryTab'
import { PdfLibrary } from '@/components/pdf/PdfLibrary'
import { MemoryTab } from '@/components/campaign/tabs/MemoryTab'
import { JournalToast } from '@/components/journal/JournalToast'
import { NoteEditor } from '@/components/journal/NoteEditor'
import { NotesView } from '@/components/journal/NotesView'
import { NowView } from '@/components/journal/NowView'
import { CharacterImage } from '@/components/character/CharacterImage'
import { CharacterPanel } from '@/components/character/CharacterPanel'
import { EditCampaignModal } from '@/components/campaign/EditCampaignModal'
import { Skeleton, SkeletonList } from '@/components/ui/Skeleton'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { ChapterList } from '@/components/session/ChapterList'
import { HowToGuide } from '@/components/HowToGuide'
import { listSessions } from '@/lib/api'
import { gameOrNull, hasFeature } from '@/games/registry'
import { gameUi } from '@/games/ui'
import { JournalContext, useJournalData, type JournalNav } from '@/hooks/useJournal'
import { useLocal } from '@/hooks/useLocal'
import { useGame } from '@/hooks/useGame'
import type { ChangeTarget, JournalEntry } from '@/lib/journal'
import { characterLine, useTr } from '@/lib/i18n'
import { rememberedTheme, themeOf, usePageTheme } from '@/lib/theme'
import type { Campaign, Session } from '@/types/database'

type Tab = 'journal' | 'overview' | 'character' | 'npcs' | 'sidekicks' | 'quests' | 'goals' | 'inventory' | 'library' | 'sessions' | 'memory' | 'notes'

const tabs: { id: Tab; label: [sv: string, en: string]; icon: LucideIcon }[] = [
  { id: 'overview', label: ['Översikt', 'Overview'], icon: User },
  { id: 'character', label: ['Karaktär', 'Character'], icon: Shield },
  { id: 'sessions', label: ['Dagbok', 'Diary'], icon: BookOpen },
  { id: 'npcs', label: ['Personer', 'People'], icon: Swords },
  { id: 'sidekicks', label: ['Följeslagare', 'Companions'], icon: Users },
  { id: 'quests', label: ['Uppdrag', 'Quests'], icon: ScrollText },
  { id: 'goals', label: ['Mål', 'Goals'], icon: Target },
  { id: 'inventory', label: ['Utrustning', 'Inventory'], icon: Package },
  { id: 'notes', label: ['Anteckningar', 'Notes'], icon: StickyNote },
  { id: 'memory', label: ['DM-minne', 'DM memory'], icon: Brain },
  { id: 'library', label: ['PDF-filer', 'PDFs'], icon: FileText },
]

export function CampaignPage() {
  const tr = useTr()
  const { id } = useParams()
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const { deleteCampaign } = useCampaignStore()
  const [campaign, setCampaign] = useState<Campaign | null>(null)
  const [savedTab, setSavedTab] = useLocal<Tab>(`${id}:campaign-tab`, 'overview')
  /** A row to show in the tab, and words for a new goal. */
  const [focus, setFocus] = useState<string | null>(null)
  const [goalDraft, setGoalDraft] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [showEdit, setShowEdit] = useState(false)
  const [showDelete, setShowDelete] = useState(false)
  const [sessions, setSessions] = useState<Session[]>([])
  const [showHowTo, setShowHowTo] = useState(false)

  usePageTheme(campaign ? themeOf(campaign) : rememberedTheme(id))
  const game = campaign ? gameOrNull(campaign) : null
  const isDnd = hasFeature(game, 'dnd-sheet')
  const play = game ? gameUi(game.id).play : undefined
  const rules = useGame(id ?? '', !!id && hasFeature(game, 'rule-engine'), null)
  const shownTabs: typeof tabs = !play ? tabs : [
    ...tabs.filter((t) => !['sidekicks', 'inventory'].includes(t.id)).map((t): typeof t =>
      t.id === 'character' ? { ...t, label: play.character.label } : t.id === 'sessions' ? { ...t, label: ['Kapitel', 'Chapters'] } : t.id === 'memory' ? { ...t, label: ['Spelledarens minne', "Game master's memory"] } : t),
    { id: 'journal', label: play.diary.label, icon: BookOpen },
  ]
  // A saved tab may belong to the other game.
  const activeTab = shownTabs.some((t) => t.id === savedTab) ? savedTab : 'overview'
  const openTab = (tab: Tab, row: string | null = null) => { setFocus(row); setGoalDraft(null); setSavedTab(tab) }
  const gamePanel = (tab: string) => play && (rules.game
    ? <Suspense fallback={<SkeletonList rows={3} />}><play.Panel campaignId={id ?? ''} tab={tab} focus={focus} game={rules.game} busy={rules.busy} act={(a) => void rules.act(a)} roll={(r) => void rules.roll(r)} leave={() => void rules.leave()} tell={() => navigate(`/campaign/${id}/play`)} /></Suspense>
    : <SkeletonList rows={3} />)

  const fetchSessions = useCallback(async () => {
    if (!id) return
    const { sessions: data } = await listSessions(id)
    setSessions(data)
  }, [id])

  useEffect(() => {
    fetchSessions()
  }, [fetchSessions])

  useEffect(() => {
    if (!id) return
    supabase
      .from('campaigns')
      .select('*')
      .eq('id', id)
      .single()
      .then(({ data }) => {
        if (data) setCampaign(data as Campaign)
        setLoading(false)
      })
  }, [id])

  const openChapter = (sessionId: string) => navigate(`/campaign/${id}/play?chapter=${sessionId}`)

  const targets: Record<ChangeTarget, Tab> = {
    quest: 'quests', goal: 'goals', npc: 'npcs', location: 'overview', faction: 'npcs', event: 'overview', character: 'character', health: 'character',
    item: play ? 'character' : 'inventory', money: play ? 'character' : 'inventory', gear: play ? 'character' : 'inventory', supplies: play ? 'character' : 'inventory',
  }
  const [note, setNote] = useState<JournalEntry | 'new' | null>(null)
  const nav: JournalNav = {
    // Places live in the play view.
    openTarget: (type, row) => (type === 'location' ? navigate(`/campaign/${id}/play`, { state: { location: row } }) : openTab(targets[type], row ?? type)),
    openSource: (source) => navigate(`/campaign/${id}/play`, { state: { source } }),
    addGoal: (title) => { openTab('goals'); setGoalDraft(title) },
    openQuickNote: () => setNote('new'),
    editNote: setNote,
  }
  const journal = useJournalData({ campaignId: id ?? '', campaign, sessions, sessionId: null, started: sessions.length > 0, nav })

  const handleDelete = async () => {
    if (!id) return
    await deleteCampaign(id)
    navigate('/dashboard')
  }

  if (!id || !user) return null
  if (loading) return (
    <div className="mx-auto max-w-5xl px-4 py-8 space-y-6" aria-busy="true" aria-label={tr('Laddar', 'Loading')}>
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-4 w-32" />
      <div className="flex gap-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-9 w-20" />)}</div>
      <SkeletonList rows={3} />
    </div>
  )
  if (!campaign) return <div className="flex h-64 items-center justify-center text-gray-500">{tr('Kampanjen hittades inte', 'Campaign not found')}</div>

  if (!game) return (
    <div className="mx-auto max-w-xl space-y-4 px-5 py-16" role="alert">
      <h1 className="font-display text-3xl text-parchment">{campaign.name}</h1>
      <p className="text-lg text-parchment-dark">{tr('Kampanjen hör till ett spel, eller en regelversion, som inte finns i den här versionen av Grimoire. Inget har ändrats.', 'This campaign belongs to a game, or a version of its rules, that is not in this version of Grimoire. Nothing has changed.')}</p>
      <Link to="/dashboard?game=all" className="text-gold underline underline-offset-4 focus-ring">{tr('Alla kampanjer', 'All campaigns')}</Link>
    </div>
  )

  const status = { active: tr('Pågår', 'Active'), paused: tr('Pausad', 'Paused'), completed: tr('Avslutad', 'Finished') }[campaign.status]

  return (
    <JournalContext value={journal}>
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-5">
      <div className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-stone">
        <Link to="/dashboard" className="inline-flex items-center gap-1 rounded-sm hover:text-parchment focus-ring">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {tr('Alla kampanjer', 'All campaigns')}
        </Link>
        <button onClick={() => setShowHowTo(true)} className="inline-flex items-center gap-1 rounded-sm hover:text-parchment focus-ring">
          <HelpCircle className="h-4 w-4" aria-hidden="true" />
          {tr('Hur man spelar', 'How to play')}
        </button>
      </div>

      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 flex-1 basis-64">
          <h1 className="font-display text-3xl leading-tight text-parchment [overflow-wrap:anywhere]">{campaign.name}</h1>
          <p className="mt-1 text-base text-stone">{[game.name, characterLine(campaign, tr), status].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={() => setShowEdit(true)} className="rounded-md p-2 text-stone hover:text-parchment focus-ring" aria-label={tr('Redigera kampanj', 'Edit campaign')}>
            <Pencil className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
          </button>
          <button onClick={() => setShowDelete(true)} className="mr-2 rounded-md p-2 text-stone hover:text-blood-light focus-ring" aria-label={tr('Radera kampanj', 'Delete campaign')}>
            <Trash2 className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
          </button>
          <Link to={`/campaign/${id}/play`} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-gold px-6 text-base font-semibold text-dark-navy hover:bg-gold-light focus-ring">
            <Play className="h-4 w-4" aria-hidden="true" />
            {tr('Spela', 'Play')}
          </Link>
        </div>
      </div>

      <div className="mb-6 flex flex-wrap gap-x-5 border-b border-navy" role="tablist" aria-label={tr('Kampanjens delar', 'Campaign sections')}>
        {shownTabs.map(({ id: tab, label, icon: Icon }) => (
          <button
            key={tab}
            role="tab"
            id={`campaign-tab-${tab}`}
            aria-selected={activeTab === tab}
            aria-controls="campaign-tab-panel"
            onClick={() => openTab(tab)}
            className={`-mb-px flex items-center gap-1.5 border-b-2 py-2 text-sm transition-colors focus-ring ${activeTab === tab ? 'border-gold text-parchment' : 'border-transparent text-stone hover:text-parchment'}`}
          >
            <Icon className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            {tr(...label)}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div id="campaign-tab-panel" role="tabpanel" aria-labelledby={`campaign-tab-${activeTab}`}>
        {activeTab === 'overview' && (
          <div className="space-y-8">
            <section aria-label={tr('Just nu', 'Right now')}><NowView>{gamePanel('now')}</NowView></section>
            <OverviewTab campaign={campaign} />
          </div>
        )}
        {rules.notice && <p role="alert" className="mb-4 text-parchment">{tr(...rules.notice.text)}{rules.notice.page != null && ` ${tr('Se s.', 'See p.')} ${rules.notice.page}.`}</p>}
        {activeTab === 'character' && isDnd && <CharacterImage key={id} campaignId={id} name={campaign.character_name} />}
        {activeTab === 'character' && (isDnd ? <CharacterPanel campaignId={id} /> : <>{gamePanel('survivor')}{gamePanel('profile')}</>)}
        {activeTab === 'journal' && <>{gamePanel('log')}{gamePanel('world')}{gamePanel('goals')}</>}
        {activeTab === 'npcs' && <NpcTab campaignId={id} focusId={focus} onOpenChapter={openChapter} />}
        {activeTab === 'sidekicks' && <SidekickTab campaignId={id} partyLevel={campaign.character_level} />}
        {activeTab === 'quests' && <QuestTab focusId={focus} />}
        {activeTab === 'goals' && <GoalsTab key={goalDraft} campaignId={id} draft={goalDraft} focusId={focus} />}
        {activeTab === 'inventory' && <InventoryTab campaignId={id} />}
        {activeTab === 'sessions' && (
          <ChapterList sessions={sessions} onRead={openChapter} />
        )}
        {activeTab === 'notes' && <NotesView />}
        {activeTab === 'memory' && <MemoryTab campaignId={id} />}
        {activeTab === 'library' && <PdfLibrary campaignId={id} userId={user.id} />}
      </div>

      <EditCampaignModal
        open={showEdit}
        campaign={campaign}
        onClose={() => setShowEdit(false)}
        onUpdated={setCampaign}
      />

      <ConfirmDialog
        open={showDelete}
        title={tr('Radera kampanjen?', 'Delete the campaign?')}
        message={tr('Kampanjen och allt i den försvinner: karaktär, dagbok, personer, uppdrag och utrustning. Det går inte att ångra.', 'The campaign and everything in it is removed: character, diary, people, quests and inventory. This cannot be undone.')}
        confirmLabel={tr('Radera', 'Delete')}
        danger
        onConfirm={handleDelete}
        onCancel={() => setShowDelete(false)}
      />

      <HowToGuide game={game} open={showHowTo} onClose={() => setShowHowTo(false)} />
      <NoteEditor note={note} onClose={() => setNote(null)} />
      <JournalToast />
    </div>
    </JournalContext>
  )
}
