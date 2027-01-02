import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Loader2, X } from 'lucide-react'
import { AudioMixer } from '@/components/audio/AudioMixer'
import { InventoryTab } from '@/components/campaign/tabs/InventoryTab'
import { MemoryTab } from '@/components/campaign/tabs/MemoryTab'
import { SidekickTab } from '@/components/campaign/tabs/SidekickTab'
import { CharacterImage } from '@/components/character/CharacterImage'
import { CharacterPanel } from '@/components/character/CharacterPanel'
import { DiceLayer } from '@/components/dice/DiceLayer'
import { GameStatePanel } from '@/components/chat/GameStatePanel'
import { CombatTracker } from '@/components/combat/CombatTracker'
import { JournalToast } from '@/components/journal/JournalToast'
import { NowStrip } from '@/components/journal/NowStrip'
import { SelectionMenu } from '@/components/journal/SelectionMenu'
import { LootReveal } from '@/components/loot/LootReveal'
import { PdfLibrary } from '@/components/pdf/PdfLibrary'
import { AreaNav } from '@/components/play/AreaNav'
import { AreaPanel } from '@/components/play/AreaPanel'
import { areasOf, firstTab, type AreaId, type OpenPanel } from '@/components/play/areas'
import { CombatStartNotice } from '@/components/play/GameOverlays'
import { GameSettings } from '@/components/play/GameSettings'
import { NarrativePanel, type ReadingPosition, type StoryHandle } from '@/components/play/NarrativePanel'
import { PlayerInput } from '@/components/play/PlayerInput'
import { SceneHeader } from '@/components/play/SceneHeader'
import { SceneImage } from '@/components/play/SceneImage'
import { SceneIntro } from '@/components/play/SceneIntro'
import { SourceBar, type SourceResult } from '@/components/play/SourceBar'
import { ChapterReader } from '@/components/session/ChapterReader'
import { SidePanel } from '@/components/side/SidePanel'
import { Button } from '@/components/ui/Button'
import { gameOrNull, hasFeature } from '@/games/registry'
import { gameUi } from '@/games/ui'
import { useAudio } from '@/hooks/useAudio'
import type { GameView } from '@/games/last-standing/view'
import { PartyContext, useAllies, useParty, type PartyTools } from '@/hooks/useParty'
import { useHeld } from '@/hooks/useHeld'
import { useDraft } from '@/hooks/useDraft'
import { shouldTell, useGame, whatHappened } from '@/hooks/useGame'
import { usePlaySession } from '@/hooks/usePlaySession'
import { JournalContext, useJournalData, type JournalNav } from '@/hooks/useJournal'
import { useLocal } from '@/hooks/useLocal'
import { useQuietMode } from '@/hooks/useQuietMode'
import { useSpeech } from '@/hooks/useSpeech'
import type { SttLanguage } from '@/hooks/useSpeechRecognition'
import { useNames } from '@/hooks/useNames'
import { useVisibleHeight } from '@/hooks/useVisibleHeight'
import type { GameState, RuleNote } from '@/lib/api'
import type { Bilingual } from '@/games/types'
import { useTr } from '@/lib/i18n'
import { addLine, takeBack } from '@/lib/party'
import type { ChangeTarget, Source } from '@/lib/journal'
import { close, closedSide, openHome, openTab, push, SIDE_BY_SIDE, topOf, type Side, type SideView } from '@/lib/side-panel'
import { readLocal, writeLocal } from '@/lib/local'
import { chapterNumber } from '@/lib/now'
import { clearMark } from '@/lib/passage'
import { detectPendingRoll, detectRollTarget, diceDisplay } from '@/lib/narrative'
import { SPEECH_PROBLEMS } from '@/lib/speech-problem'
import { cleanForSpeech } from '@/lib/speech-text'
import { rememberedTheme, themeOf, usePageTheme } from '@/lib/theme'
import { useAuthStore } from '@/stores/authStore'
import type { AmbientType, MusicMood, SfxType } from '@/stores/audioStore'
import { useCombatStore } from '@/stores/combatStore'
import { isHeld, newCast, useDiceHeld, useDiceStore, whenSettled, type Cast } from '@/stores/diceStore'
import { useSpeechStore } from '@/stores/speechStore'

const MODEL_ADMIN = 'marcus.hultberg@live.se'

export function PlayPage() {
  const { id } = useParams()
  const user = useAuthStore((s) => s.user)
  if (!id || !user) return null
  // The key gives each campaign its own state: nothing carries over.
  return <Play key={id} campaignId={id} userId={user.id} canChooseModel={user.email === MODEL_ADMIN} />
}

/** Tabs that look the same in every game. */
const SHARED_TABS = { game: 1, audio: 1, memory: 1, library: 1 }

/** The dice of each game, the most common first. */
const DICE = { rules: [10, 12, 6, 8, 20], dnd: [20, 8, 6, 4, 10, 12] }

interface TabMemory { tabs: Partial<Record<AreaId, string>> }
/** The areas that share the side panel. */
const SIDE_TABS = { diary: 'journal', world: 'world', party: 'party' } as const
const isSide = (area: AreaId): area is keyof typeof SIDE_TABS => area in SIDE_TABS
const AREA_OF = { journal: 'diary', world: 'world', party: 'party' } as const
const besideStory = () => window.matchMedia(SIDE_BY_SIDE).matches

interface PlayProps {
  campaignId: string
  userId: string
  canChooseModel: boolean
}

function Play({ campaignId, userId, canChooseModel }: PlayProps) {
  const tr = useTr()
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const [panel, setPanel] = useState<OpenPanel | null>(null)
  const [side, setSide] = useState<Side>(closedSide)
  /** Which field in the side panel should have the cursor. The number makes the same wish count twice. */
  const [cursor, setCursor] = useState<{ in: 'note' | 'search' | null; n: number }>({ in: null, n: 0 })
  /** A passage opened from a note or a search, and whether it was found. */
  const [opened, setOpened] = useState<{ source: Source; result: SourceResult } | null>(null)
  const [memory, setMemory] = useLocal<TabMemory>(`${campaignId}:tabs`, { tabs: {} })
  const story = useRef<StoryHandle>(null)
  const [returning, setReturning] = useState(false)
  const returnTo = useRef<ReadingPosition>(null)
  const [reading] = useState(() => readLocal<{ session: string; position: ReadingPosition } | null>(userId, `${campaignId}:reading`, null))
  const [input, setInput] = useDraft(`${campaignId}:say`)
  const [rollInput, setRollInput] = useDraft(`${campaignId}:roll`)
  /** The number the app rolled last, kept out of sight until the die lies still. */
  const [thrown, setThrown] = useState<string | null>(null)
  const held = useDiceHeld()
  const stage = useRef<HTMLDivElement>(null)
  const floor = useRef<HTMLDivElement>(null)
  const [loot, setLoot] = useState<Pick<GameState, 'lootFound' | 'currencyFound'> | null>(null)
  const [combatNotice, setCombatNotice] = useState(false)
  const opener = useRef<HTMLElement | null>(null)
  /** Shows the fight, unless the player already has something open. */
  const setCombatPanel = useRef(() => {})
  useEffect(() => { setCombatPanel.current = () => { if (!panel && !side.open) setPanel({ area: 'combat', tab: 'tracker' }) } })

  const inCombat = useCombatStore((s) => s.inCombat)
  const receiveGame = useRef<(game: GameView) => void>(() => {})
  const receiveParty = useRef<(party: PartyTools['view'] & object) => void>(() => {})
  const receiveNote = useRef<(note: RuleNote) => void>(() => {})

  useVisibleHeight()
  useQuietMode()

  // --- Voice and sound ---
  const narratorVoice = useRef<string | null>(null)
  const { speakPlain, enqueueSentence, stop, pause, resume, resetStopped, speaking, paused, problem: speechProblem, dismissProblem } = useSpeech(narratorVoice)
  const speechEnabled = useSpeechStore((s) => s.enabled)
  const autoRead = useSpeechStore((s) => s.autoRead)
  const ttsLanguage = useSpeechStore((s) => s.ttsLanguage)
  const sttLang: SttLanguage = ttsLanguage === 'sv' ? 'sv-SE' : 'en-US'
  const { playAmbient, playMusic, playSfx, stopAll: stopAudio, tryUnlock: unlockAudio } = useAudio(campaignId)
  const unspoken = useRef('')
  const silence = useRef(stop)
  useEffect(() => { silence.current = stop })
  useEffect(() => () => silence.current(), [])

  const speakSoFar = useCallback((chunk: string) => {
    if (!speechEnabled || !autoRead) return
    // The voice waits for the dice, like the text.
    if (isHeld(useDiceStore.getState())) { unspoken.current += chunk; return }
    // Split at sentence and paragraph ends so the voice can start early.
    const parts = (unspoken.current + chunk).split(/(?<=[.!?])\s+(?=[A-ZÅÄÖ"'])|(?<=\n\n)/)
    unspoken.current = parts.pop() ?? ''
    for (const part of parts) {
      const text = cleanForSpeech(part)
      if (text) enqueueSentence(text)
    }
  }, [speechEnabled, autoRead, enqueueSentence])

  const speakRest = useCallback(async () => {
    await whenSettled()
    if (useDiceStore.getState().campaignId !== campaignId) return
    const text = cleanForSpeech(unspoken.current)
    unspoken.current = ''
    if (text) enqueueSentence(text)
  }, [enqueueSentence, campaignId])

  const speakNow = (text: string) => {
    stop()
    speakPlain(cleanForSpeech(text))
  }

  // --- What a reply changes on screen ---
  const onGameState = useCallback(async (state: GameState) => {
    await whenSettled()
    if (useDiceStore.getState().campaignId !== campaignId) return
    if (state.combatStart) {
      setCombatNotice(true)
      // Beside the story only. On a phone the panel would cover it.
      if (window.matchMedia('(min-width: 64rem)').matches) setCombatPanel.current()
    }
    if (state.audio?.ambient !== undefined) playAmbient(state.audio.ambient as AmbientType | null)
    if (state.audio?.music !== undefined) playMusic(state.audio.music as MusicMood | null)
    for (const sfx of state.audio?.sfx ?? []) playSfx(sfx as SfxType)
    if (state.levelUp) playSfx('level_up' as SfxType)
    if (state.lootFound?.length || state.currencyFound) setLoot({ lootFound: state.lootFound, currencyFound: state.currencyFound })
  }, [campaignId, playAmbient, playMusic, playSfx])

  const play = usePlaySession({
    campaignId, ttsLanguage, onStoryChunk: speakSoFar, onStoryDone: useCallback(() => void speakRest(), [speakRest]), onGameState: useCallback((state: GameState) => void onGameState(state), [onGameState]),
    onGame: useCallback((next: GameView) => receiveGame.current(next), []),
    onRuleNote: useCallback((note: RuleNote) => receiveNote.current(note), []),
    onParty: useCallback((next: PartyTools['view'] & object) => receiveParty.current(next), []),
    onThrows: useCallback((casts: Cast[]) => { useDiceStore.getState().present(campaignId, casts) }, [campaignId]),
    onTooLong: useCallback((text: string) => setInput((now) => now || text), [setInput]),
  })
  const { campaign, moment, streaming } = play
  const messages = useHeld(play.messages, held)
  const suggestions = useHeld(play.suggestions, held)
  const gameInfo = campaign ? gameOrNull(campaign) : null
  useEffect(() => { narratorVoice.current = gameInfo?.narrator.voiceId ?? null }, [gameInfo])
  const unknownGame = !!campaign && !gameInfo
  usePageTheme(campaign ? themeOf(campaign) : rememberedTheme(campaignId))
  const ui = gameInfo ? gameUi(gameInfo.id).play : undefined
  const areas = areasOf(ui)
  const rules = useGame(campaignId, hasFeature(gameInfo, 'rule-engine'), play.waitingForLateReply)
  const game = useHeld(rules.game, held)
  useEffect(() => {
    receiveGame.current = rules.receive
    receiveNote.current = rules.note
  }, [rules.receive, rules.note])

  // --- The group ---
  const group = useParty(campaignId, gameInfo?.id ?? null, `${play.waitingForLateReply}:${rules.game?.version ?? 0}`)
  const partyView = useHeld(group.view, held)
  useEffect(() => { receiveParty.current = group.receive }, [group.receive])
  /** The words put in the field last. */
  const [suggested, setSuggested] = useState<string | null>(null)
  const storyLanguage = campaign?.game_settings?.language === 'sv' ? 0 : 1
  const suggest = (text: Bilingual) => {
    const line = text[storyLanguage]
    const el = document.getElementById('say') as HTMLTextAreaElement | null
    // The cursor stays where the player left it in their own text.
    const spot = el?.value.trim() ? [el.selectionStart, el.selectionEnd] : null
    setInput((now) => addLine(now, line))
    setSuggested(line)
    requestAnimationFrame(() => el?.setSelectionRange(spot?.[0] ?? line.length, spot?.[1] ?? line.length))
  }

  // --- Turns ---
  const send = async (displayed: string, modelText?: string) => {
    unlockAudio()
    if (speaking) stop()
    unspoken.current = ''
    resetStopped()
    return play.send(displayed, modelText)
  }

  const say = async () => {
    const text = input.trim()
    if (!text || streaming) return
    // The draft is only cleared once the turn is safely stored.
    if (await send(text)) setInput((now) => (now.trim() === text ? '' : now))
  }

  const rolling = held && thrown !== null && rollInput === thrown
  const rollDie = () => {
    if (held) return
    const value = Math.floor(Math.random() * 20) + 1
    const reply = messages[messages.length - 1]
    const request = reply?.role === 'assistant' ? detectPendingRoll(reply.content) : null
    const target = request && detectRollTarget(reply.content)
    const title = request && (target === null ? request : `${request} · DC ${target}`)
    const shown = useDiceStore.getState().present(campaignId, [newCast('d20', {
      title: title ? [title, title] : ['Tärningsslag', 'Dice roll'], dice: [{ sides: 20, value, counts: true }], bonus: [], total: value, success: null, crit: null,
    })])
    // Saved in the draft at once: a reload in the middle keeps the same roll.
    setThrown(shown ? String(value) : null)
    setRollInput(String(value))
  }

  const sendRoll = async () => {
    const text = rollInput.trim()
    if (!text || streaming || rolling) return
    const result = Number(text)
    const isResult = Number.isInteger(result) && result >= 1 && result <= 30
    const sent = isResult ? await send(diceDisplay(result)) : await send(text, `[Skill Check Request] ${text}`)
    if (sent) setRollInput('')
  }

  // --- Games with saved rolls ---
  const tell = (from = rules.game) => {
    // A turn that is saved but unanswered is continued, not sent once more.
    if (play.messages[play.messages.length - 1]?.role === 'user') void play.retry()
    else if (from) void send([...new Set(whatHappened(from).map((title) => tr(...title)))].join('. '))
  }
  const afterStep = async (step: Promise<GameView | null>) => {
    const before = rules.game
    const after = await step
    if (before && after && shouldTell(before, after)) tell(after)
  }
  const playProps = game && {
    game,
    busy: rules.busy || streaming || play.ending || held,
    act: (action: Parameters<typeof rules.act>[0]) => void afterStep(rules.act(action)),
    roll: (input: Parameters<typeof rules.roll>[0]) => void afterStep(rules.roll(input)),
    leave: () => void rules.leave(),
    tell: () => tell(),
  }

  const begin = () =>
    void send(moment?.kind === 'new' ? tr('Jag är redo. Berättelsen kan börja.', 'I am ready. Let the story begin.') : tr('Jag fortsätter där vi var.', 'I continue from where we were.'))

  // --- Panels and diary ---
  const chapterId = params.get('chapter')
  const chapters = play.sessions.filter((s) => s.ended_at)
  const chapterIndex = chapters.findIndex((s) => s.id === chapterId)
  const chapter = play.sessions.find((s) => s.id === chapterId && s.id !== play.session?.id) ?? null

  const openChapter = useCallback((sessionId: string) => {
    setOpened(null)
    setParams({ chapter: sessionId })
    // Over the story it makes room for the chapter, and is found again as it was.
    if (!besideStory()) { setPanel(null); setSide((s) => ({ ...s, open: false })) }
  }, [setParams])
  const closeChapter = useCallback(() => { clearMark(); setOpened(null); setParams({}) }, [setParams])

  /** The way back for the focus is only set when nothing was open before. */
  const remember = () => { if (!panel && !side.open) opener.current = document.activeElement as HTMLElement | null }
  const refocus = () => requestAnimationFrame(() => opener.current?.isConnected && opener.current.focus())
  const showPanel = (next: OpenPanel) => {
    setPanel(next)
    setMemory((m) => ({ tabs: { ...m.tabs, [next.area]: next.tab } }))
  }
  const openPanel = (next: OpenPanel) => {
    remember()
    setSide((s) => ({ ...s, open: false }))
    showPanel(next)
  }
  // Back to the word or button that opened the panel.
  const closePanel = () => { setPanel(null); refocus() }

  /** Every way into the side panel. What was being written elsewhere is left alone. */
  const openSide = (change: (s: Side) => Side, field: 'note' | 'search' | null = null) => {
    remember()
    setPanel(null)
    setSide(change)
    setCursor((c) => ({ in: field, n: c.n + 1 }))
  }
  const closeSide = () => { setSide(close); refocus() }
  const showCard = (view: SideView) => openSide((s) => push(s, view))
  const search = () => openSide((s) => openTab(s, s.tab), 'search')

  const toggleArea = (area: AreaId) => {
    if (isSide(area)) {
      const tab = SIDE_TABS[area]
      return side.open && side.tab === tab ? closeSide() : openSide((s) => openTab(s, tab))
    }
    if (panel?.area === area) return closePanel()
    const last = memory.tabs[area]
    openPanel(last && last in areas[area].tabs ? { area, tab: last } : firstTab(areas, area))
  }
  const openNpc = (id: string) => showCard({ kind: 'person', id })
  const openLocation = (id: string) => showCard({ kind: 'place', id })

  // --- The journal ---
  const openSource = (source: Source) => {
    if (!opened) returnTo.current = story.current?.position() ?? null
    if (!besideStory()) { setPanel(null); setSide((s) => ({ ...s, open: false })) }
    const inScene = source.sessionId === play.session?.id
    const known = play.sessions.some((s) => s.id === source.sessionId)
    setOpened({ source, result: inScene || known ? null : 'gone' })
    if (inScene) {
      if (chapterId) setParams({})
      // Once the panel has made room and the scene is in view again.
      requestAnimationFrame(() => requestAnimationFrame(() => setOpened({ source, result: story.current?.show(source) ?? 'gone' })))
    } else if (known) setParams({ chapter: source.sessionId })
  }
  const backToScene = () => {
    clearMark()
    setOpened(null)
    if (chapterId) setParams({})
    setReturning(true)
  }
  // The scene can only take focus once the chapter above it is gone.
  useEffect(() => {
    if (!returning || chapterId) return
    setReturning(false)
    story.current?.restore(returnTo.current)
    if (window.matchMedia('(pointer: fine)').matches) document.getElementById('say')?.focus({ preventScroll: true })
  }, [returning, chapterId])
  const openNow = () => openSide((s) => openHome(s, 'journal', 'now'))
  const openTarget = (type: ChangeTarget, id: string | null) => {
    const own = (focus: string): OpenPanel => ({ area: 'character', tab: 'survivor', focus })
    switch (type) {
      case 'npc': return id ? openNpc(id) : openSide((s) => openHome(s, 'world', 'people'))
      case 'location': return id ? openLocation(id) : openSide((s) => openHome(s, 'world', 'places'))
      case 'quest': return id ? showCard({ kind: 'quest', id }) : openSide((s) => openHome(s, 'journal', 'quests'))
      case 'goal': return id ? showCard({ kind: 'goal', id }) : openSide((s) => openHome(s, 'journal', 'quests'))
      case 'faction': return openSide((s) => openHome(s, 'world', 'groups'))
      case 'health': return openPanel(ui ? own('health') : { area: 'character', tab: 'status' })
      case 'supplies': return openPanel(ui ? own('supplies') : { area: 'character', tab: 'inventory' })
      case 'item': case 'gear': case 'money': return openPanel(ui ? own('gear') : { area: 'character', tab: 'inventory' })
      case 'character': return openPanel({ area: 'character', tab: ui ? 'profile' : 'sheet' })
      default: return openNow()
    }
  }
  const nav: JournalNav = {
    openTarget, openSource,
    addGoal: (title) => showCard({ kind: 'goal', id: null, draft: title }),
    openQuickNote: () => openSide((s) => {
      const top = topOf(s)
      if (!s.open) return openHome(s, 'journal')
      return s.tab === 'journal' && top.view.kind === 'home' && !top.query ? s : push(s, { kind: 'home' })
    }, 'note'),
    editNote: (entry) => showCard({ kind: 'note', id: entry.id, edit: true }),
  }
  const journal = useJournalData({ campaignId, campaign, sessions: play.sessions, sessionId: play.session?.id ?? null, started: !!moment && moment.kind !== 'new', nav })

  // The same object until a name changes, so the story is not drawn again for nothing.
  const names = useNames(journal.npcs, journal.places)
  const canReturn = side.stacks[side.tab].length > 1 || topOf(side).query !== ''

  const personNames = useMemo(() => new Map(journal.npcs.map((n) => [n.id, n.name])), [journal.npcs])
  useAllies(partyView, personNames, useCallback((text: Bilingual) => tr(...text), [tr]))
  const party: PartyTools = {
    view: partyView, status: group.status, load: group.load, choose: group.choose,
    suggest, suggested: suggested && input.includes(suggested) ? suggested : null,
    takeBack: () => { if (suggested) setInput((now) => takeBack(now, suggested)); setSuggested(null) },
    toField: () => {
      if (!besideStory()) setSide((s) => ({ ...s, open: false }))
      if (chapterId) closeChapter()
      requestAnimationFrame(() => document.getElementById('say')?.focus())
    },
    show: showCard,
    names: ui ? { own: ['Din överlevare', 'Your survivor'], group: ['Din grupp', 'Your group'] } : { own: ['Din karaktär', 'Your character'], group: ['Ditt sällskap', 'Your party'] },
    inFight: ui ? !!game?.survivor.encounter : inCombat, kits: game?.survivor.kits ?? 0,
  }

  const { refresh: refreshJournal } = journal
  const wasStreaming = useRef(false)
  useEffect(() => {
    if (wasStreaming.current && !streaming) void refreshJournal()
    wasStreaming.current = streaming
  }, [streaming, refreshJournal])

  // A source opened from the campaign page.
  const wanted = location.state as { source?: Source; location?: string } | null
  const openWanted = useRef<(w: { source?: Source; location?: string }) => void>(() => {})
  useEffect(() => { openWanted.current = (w) => (w.source ? openSource(w.source) : w.location && openLocation(w.location)) })
  useEffect(() => {
    if (!(wanted?.source || wanted?.location) || play.loading) return
    // Leaves nothing behind that would open it again on a reload.
    navigate('.', { replace: true, state: null })
    openWanted.current(wanted)
  }, [wanted, play.loading, navigate])

  const openSearch = useRef(search)
  useEffect(() => { openSearch.current = search })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch.current() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const endSession = async (read: boolean) => {
    const ended = await play.end()
    if (!ended) return
    stop()
    stopAudio()
    setPanel(null)
    setSide(close)
    if (read) openChapter(ended.id)
  }

  const closeLoot = useCallback(() => setLoot(null), [])
  const lootSound = useCallback(() => playSfx('loot_pickup'), [playSfx])

  const lastMessage = messages[messages.length - 1]
  const pendingRoll = !ui && !streaming && lastMessage?.role === 'assistant' ? detectPendingRoll(lastMessage.content) : null

  if (unknownGame) {
    return (
      <div className="mx-auto max-w-xl space-y-4 px-5 py-16" role="alert">
        <h1 className="font-display text-3xl text-parchment">{campaign.name}</h1>
        <p className="text-lg text-parchment-dark">{tr('Kampanjen hör till ett spel, eller en regelversion, som inte finns i den här versionen av Grimoire. Inget har ändrats.', 'This campaign belongs to a game, or a version of its rules, that is not in this version of Grimoire. Nothing has changed.')}</p>
        <Link to="/dashboard?game=all" className="text-gold underline underline-offset-4 focus-ring">{tr('Alla kampanjer', 'All campaigns')}</Link>
      </div>
    )
  }

  const part = (tab: string) => ui && playProps && <Suspense fallback={null}><ui.Panel {...playProps} campaignId={campaignId} tab={tab} focus={panel?.focus} /></Suspense>
  const latestReply = messages.findLast((m) => m.role === 'assistant')?.id ?? null

  return (
    <JournalContext value={journal}>
    <PartyContext value={party}>
    <div className="play-ground flex h-[var(--app-height,100dvh)] flex-col overflow-hidden">
      <SceneHeader
        showHealth={!ui}
        campaign={campaign}
        moment={moment}
        canEnd={!!play.session && messages.length > 0 && !streaming}
        ending={play.ending}
        onEnd={() => void endSession(true)}
        onOpenHealth={() => openPanel({ area: 'character', tab: 'status' })}
        onSearch={search}
        onOpenAudio={() => openPanel({ area: 'settings', tab: 'audio' })}
        speech={{
          enabled: speechEnabled, speaking, paused, pause, resume, stop,
          toggle: () => useSpeechStore.getState().setEnabled(!speechEnabled),
        }}
      />

      {ui && game && <Suspense fallback={null}><ui.Status game={game} onOpen={(focus) => openPanel({ area: 'character', tab: 'survivor', focus })} /></Suspense>}

      <div className="relative flex min-h-0 flex-1 flex-col md:flex-row">
        <AreaNav areas={areas} unseen={journal.unseen.reduce((n, t) => n + t.changes.length, 0)} inCombat={ui ? !!game?.survivor.encounter : inCombat} active={side.open ? AREA_OF[side.tab] : panel?.area ?? null} needsCare={!!partyView?.members.some((m) => m.presence === 'here' && m.needsCare)} onSelect={toggleArea} />

        <main ref={stage} className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          {opened && <SourceBar result={opened.result} onBack={backToScene} onPanel={!side.open && canReturn ? () => openSide((s) => openTab(s, s.tab)) : undefined} />}
          {chapter && campaign && (
            <ChapterReader
              key={chapter.id}
              campaign={campaign}
              session={chapter}
              number={chapterNumber(play.sessions, chapter.id)}
              source={opened?.source.sessionId === chapter.id ? opened.source : null}
              onSourceShown={(result) => setOpened((now) => now && { ...now, result })}
              onClose={closeChapter}
              onPrevious={chapterIndex >= 0 && chapters[chapterIndex + 1] ? () => openChapter(chapters[chapterIndex + 1].id) : undefined}
              onNext={chapterIndex > 0 ? () => openChapter(chapters[chapterIndex - 1].id) : undefined}
              onOpenNpc={openNpc}
              onOpenLocation={openLocation}
              onOpenChapter={openChapter}
              onAddGoal={nav.addGoal}
              onSpeak={speechEnabled ? speakNow : undefined}
            />
          )}
          {/* Kept in place under a chapter, so the draft, the cursor and the reading position are untouched. */}
          <div className={`flex min-h-0 flex-col ${chapter ? 'invisible absolute inset-0 -z-10' : 'relative flex-1'}`}>
              {campaign && (
                <SceneImage
                  campaign={campaign}
                  src={moment?.place?.imageUrl ?? null}
                  size={messages.length < 2 ? 'large' : messages.length < 6 ? 'small' : 'none'}
                  layout={side.open ? 'above' : panel ? 'none' : 'beside'}
                  title={messages.length > 0 ? moment?.place?.name ?? null : null}
                />
              )}
              <div className="relative flex min-h-0 flex-1 flex-col">
                {play.loading ? (
                  <div className="flex flex-1 items-center justify-center" role="status" aria-label={tr('Laddar', 'Loading')}>
                    <Loader2 className="h-6 w-6 animate-spin text-gold/60" aria-hidden="true" />
                  </div>
                ) : play.loadFailed || !campaign || !moment ? (
                  <div className="flex-1 space-y-4 px-5 py-10 md:px-10" role="alert">
                    <p className="font-body text-xl text-parchment">{tr('Kampanjen kunde inte hämtas.', 'The campaign could not be loaded.')}</p>
                    <p className="text-stone">{tr('Inget har ändrats. Kontrollera anslutningen och försök igen.', 'Nothing has changed. Check your connection and try again.')}</p>
                    <Button onClick={() => void play.open()}>{tr('Försök igen', 'Try again')}</Button>
                  </div>
                ) : messages.length > 0 ? (
                  <NarrativePanel
                    ref={story}
                    sessionId={play.session?.id ?? null}
                    startAt={reading && reading.session === play.session?.id ? reading.position : null}
                    onPosition={(position) => { if (play.session && !opened) writeLocal(userId, `${campaignId}:reading`, position && { session: play.session.id, position }) }}
                    messages={messages}
                    streaming={streaming}
                    characterName={campaign.character_name}
                    speechEnabled={speechEnabled}
                    onSpeak={speakNow}
                    names={names}
                    onOpenName={(link) => (link.kind === 'npc' ? openNpc(link.id) : openLocation(link.id))}
                    waitingForLateReply={play.waitingForLateReply}
                    unanswered={play.unanswered}
                    onRetry={() => void play.retry()}
                  />
                ) : (
                  <SceneIntro campaign={campaign} moment={moment} disabled={streaming} onBegin={begin} onReadDiary={openChapter} />
                )}

                <div ref={floor} aria-hidden="true" />
                {combatNotice && <CombatStartNotice onDone={() => setCombatNotice(false)} onOpen={() => openPanel(firstTab(areas, 'combat'))} />}

                {loot && (
                  <LootReveal items={loot.lootFound ?? []} currency={loot.currencyFound} onClose={closeLoot} onPlaySfx={lootSound} />
                )}

                {play.error && (
                  <div role="alert" className="flex items-start gap-3 border-t border-blood-light/40 bg-blood/40 px-4 py-2 text-sm text-parchment md:px-10">
                    <span className="flex-1">{play.error}</span>
                    <button onClick={play.dismissError} className="rounded p-0.5 focus-ring" aria-label={tr('Stäng meddelandet', 'Dismiss message')}>
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                )}

                {speechEnabled && speechProblem && (
                  <div role="alert" className="flex items-start gap-3 border-t border-gold/40 bg-dark-navy px-4 py-2 text-sm text-parchment md:px-10">
                    <span className="flex-1">{tr(...SPEECH_PROBLEMS[speechProblem])}</span>
                    <button onClick={dismissProblem} className="rounded p-0.5 focus-ring" aria-label={tr('Stäng meddelandet', 'Dismiss message')}>
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                )}

                {rules.notice && (
                  <div role="alert" className="flex items-start gap-3 border-t border-gold/40 bg-dark-navy px-4 py-2 text-base text-parchment md:px-10">
                    <span className="flex-1">{tr(...rules.notice.text)}{rules.notice.page != null && ` ${tr('Se s.', 'See p.')} ${rules.notice.page}.`}</span>
                    {ui && !game && <Button size="sm" variant="outline" onClick={() => { rules.dismiss(); void rules.reload() }}>{tr('Försök igen', 'Try again')}</Button>}
                    <button onClick={rules.dismiss} className="rounded p-0.5 focus-ring" aria-label={tr('Stäng meddelandet', 'Dismiss message')}><X className="h-4 w-4" aria-hidden="true" /></button>
                  </div>
                )}
                {ui && playProps && <Suspense fallback={null}><ui.Tray {...playProps} /></Suspense>}

                {campaign && moment && <NowStrip onOpen={openNow} />}
                {campaign && moment && (
                  <PlayerInput
                    onNote={journal.status === 'ready' || journal.status === 'loading' ? () => journal.compose() : undefined}
                    manualRoll={!ui}
                    rollRequest={ui && game && ui.canRequestCheck(game) ? (close) => (
                      <Suspense fallback={null}>
                        <ui.CheckRequest busy={rules.busy || streaming || play.ending || held} ask={(text) => void send(text).then((sent) => { if (sent) close() })} />
                      </Suspense>
                    ) : undefined}
                    input={input}
                    onInputChange={setInput}
                    onSend={() => void say()}
                    rollInput={rollInput}
                    onRollInputChange={setRollInput}
                    onRollSend={() => void sendRoll()}
                    onRollDie={rollDie}
                    rolling={rolling}
                    pendingRoll={pendingRoll}
                    suggestions={suggestions}
                    streaming={streaming || play.ending}
                    sttLang={sttLang}
                    onSttTranscript={(text) => setInput((now) => (now.trim() ? `${now.trimEnd()} ${text}` : text))}
                  />
                )}
              </div>
          </div>
        </main>

        {panel && campaign && (
          <AreaPanel areas={areas} panel={panel} onChange={showPanel} onClose={closePanel}>
            {panel.tab === 'sheet' && <CharacterImage key={campaignId} campaignId={campaignId} name={campaign.character_name} />}
            {!(panel.tab in SHARED_TABS) && part(panel.tab)}
            {panel.tab === 'sheet' && <CharacterPanel campaignId={campaignId} />}
            {panel.tab === 'inventory' && <InventoryTab campaignId={campaignId} />}
            {panel.tab === 'companions' && <SidekickTab campaignId={campaignId} partyLevel={campaign.character_level} />}
            {panel.tab === 'status' && <GameStatePanel campaign={campaign} />}

            {panel.tab === 'tracker' && <CombatTracker />}

            {panel.tab === 'game' && (
              <GameSettings
                campaign={campaign}
                canChooseModel={canChooseModel}
                onProviderChange={(provider) => void play.setProvider(provider)}
                canEnd={!!play.session && messages.length > 0 && !streaming && !play.ending}
                onNewSession={() => void endSession(false)}
              />
            )}
            {panel.tab === 'audio' && gameInfo && <AudioMixer narrator={gameInfo.narrator} />}
            {panel.tab === 'memory' && <MemoryTab campaignId={campaignId} />}
            {panel.tab === 'library' && <PdfLibrary campaignId={campaignId} userId={userId} />}
          </AreaPanel>
        )}
        {side.open && campaign && (
          <SidePanel
            side={side} onSide={setSide} onClose={closeSide}
            labels={{ journal: areas.diary.label, world: areas.world.label, party: areas.party.label }}
            chaptersLabel={areas.diary.tabs.chapters}
            part={(tab) => part(tab) || null}
            quickFocus={cursor.in === 'note' ? cursor.n : 0}
            searchFocus={cursor.in === 'search' ? cursor.n : 0}
            currentChapterId={chapterId}
            newSince={play.sessions[0]?.started_at ?? null}
            onOpenChapter={openChapter}
            onTravelled={() => void play.refresh(false).catch(() => {})}
          />
        )}
      </div>
      <SelectionMenu latestMessageId={latestReply} />
      <JournalToast />
      {gameInfo && <DiceLayer campaignId={campaignId} userId={userId} theme={gameInfo.theme} kinds={ui ? DICE.rules : DICE.dnd} top={stage} floor={floor} />}
    </div>
    </PartyContext>
    </JournalContext>
  )
}
