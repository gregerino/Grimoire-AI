import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Loader2, X } from 'lucide-react'
import { AudioMixer } from '@/components/audio/AudioMixer'
import { GoalsTab } from '@/components/campaign/tabs/GoalsTab'
import { InventoryTab } from '@/components/campaign/tabs/InventoryTab'
import { MemoryTab } from '@/components/campaign/tabs/MemoryTab'
import { NotesTab } from '@/components/campaign/tabs/NotesTab'
import { NpcTab } from '@/components/campaign/tabs/NpcTab'
import { QuestTab } from '@/components/campaign/tabs/QuestTab'
import { SidekickTab } from '@/components/campaign/tabs/SidekickTab'
import { CharacterImage } from '@/components/character/CharacterImage'
import { CharacterPanel } from '@/components/character/CharacterPanel'
import { GameStatePanel } from '@/components/chat/GameStatePanel'
import { CombatTracker } from '@/components/combat/CombatTracker'
import { LootReveal } from '@/components/loot/LootReveal'
import { PdfLibrary } from '@/components/pdf/PdfLibrary'
import { AreaNav } from '@/components/play/AreaNav'
import { AreaPanel } from '@/components/play/AreaPanel'
import { areasOf, firstTab, type AreaId, type OpenPanel } from '@/components/play/areas'
import { CombatStartNotice } from '@/components/play/GameOverlays'
import { GameSettings } from '@/components/play/GameSettings'
import { NarrativePanel } from '@/components/play/NarrativePanel'
import { PlayerInput } from '@/components/play/PlayerInput'
import { SceneHeader } from '@/components/play/SceneHeader'
import { SceneImage } from '@/components/play/SceneImage'
import { SceneIntro } from '@/components/play/SceneIntro'
import { ChapterList } from '@/components/session/ChapterList'
import { ChapterReader } from '@/components/session/ChapterReader'
import { Button } from '@/components/ui/Button'
import { LocationList } from '@/components/world/LocationList'
import { ReputationPanel } from '@/components/world/ReputationPanel'
import { gameOrNull, hasFeature } from '@/games/registry'
import { gameUi } from '@/games/ui'
import { useAudio } from '@/hooks/useAudio'
import type { GameView } from '@/games/last-standing/view'
import { useDraft } from '@/hooks/useDraft'
import { shouldTell, useGame, whatHappened } from '@/hooks/useGame'
import { usePlaySession } from '@/hooks/usePlaySession'
import { useQuietMode } from '@/hooks/useQuietMode'
import { useSpeech } from '@/hooks/useSpeech'
import type { SttLanguage } from '@/hooks/useSpeechRecognition'
import { useVisibleHeight } from '@/hooks/useVisibleHeight'
import type { GameState, RuleNote } from '@/lib/api'
import { useTr } from '@/lib/i18n'
import { detectPendingRoll, diceDisplay } from '@/lib/narrative'
import { cleanForSpeech } from '@/lib/speech-text'
import { rememberedTheme, themeOf, usePageTheme } from '@/lib/theme'
import { useAuthStore } from '@/stores/authStore'
import type { AmbientType, MusicMood, SfxType } from '@/stores/audioStore'
import { useCombatStore } from '@/stores/combatStore'
import { useSpeechStore } from '@/stores/speechStore'
import { useWorldStore } from '@/stores/worldStore'

const MODEL_ADMIN = 'marcus.hultberg@live.se'

export function PlayPage() {
  const { id } = useParams()
  const user = useAuthStore((s) => s.user)
  if (!id || !user) return null
  // The key gives each campaign its own state: nothing carries over.
  return <Play key={id} campaignId={id} userId={user.id} canChooseModel={user.email === MODEL_ADMIN} />
}

/** Tabs that look the same in every game. */
const SHARED_TABS = { chapters: 1, quests: 1, goals: 1, notes: 1, locations: 1, npcs: 1, game: 1, audio: 1, memory: 1, library: 1 }

interface PlayProps {
  campaignId: string
  userId: string
  canChooseModel: boolean
}

function Play({ campaignId, userId, canChooseModel }: PlayProps) {
  const tr = useTr()
  const [params, setParams] = useSearchParams()
  const [panel, setPanel] = useState<OpenPanel | null>(null)
  const [focusNpcId, setFocusNpcId] = useState<string | null>(null)
  const [goalDraft, setGoalDraft] = useState<string | null>(null)
  const [input, setInput] = useDraft(`${campaignId}:say`)
  const [rollInput, setRollInput] = useDraft(`${campaignId}:roll`)
  const [loot, setLoot] = useState<Pick<GameState, 'lootFound' | 'currencyFound'> | null>(null)
  const [combatNotice, setCombatNotice] = useState(false)
  const opener = useRef<HTMLElement | null>(null)

  const inCombat = useCombatStore((s) => s.inCombat)
  const receiveGame = useRef<(game: GameView) => void>(() => {})
  const receiveNote = useRef<(note: RuleNote) => void>(() => {})

  useVisibleHeight()
  useQuietMode()

  // --- Voice and sound ---
  const { speakPlain, enqueueSentence, stop, pause, resume, resetStopped, speaking, paused } = useSpeech()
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
    // Split at sentence and paragraph ends so the voice can start early.
    const parts = (unspoken.current + chunk).split(/(?<=[.!?])\s+(?=[A-ZÅÄÖ"'])|(?<=\n\n)/)
    unspoken.current = parts.pop() ?? ''
    for (const part of parts) {
      const text = cleanForSpeech(part)
      if (text) enqueueSentence(text)
    }
  }, [speechEnabled, autoRead, enqueueSentence])

  const speakRest = useCallback(() => {
    const text = cleanForSpeech(unspoken.current)
    unspoken.current = ''
    if (text) enqueueSentence(text)
  }, [enqueueSentence])

  const speakNow = (text: string) => {
    stop()
    speakPlain(cleanForSpeech(text))
  }

  // --- What a reply changes on screen ---
  const onGameState = useCallback((state: GameState) => {
    if (state.combatStart) {
      setCombatNotice(true)
      // Beside the story only. On a phone the panel would cover it.
      if (window.matchMedia('(min-width: 64rem)').matches) setPanel((open) => open ?? { area: 'combat', tab: 'tracker' })
    }
    if (state.audio?.ambient !== undefined) playAmbient(state.audio.ambient as AmbientType | null)
    if (state.audio?.music !== undefined) playMusic(state.audio.music as MusicMood | null)
    for (const sfx of state.audio?.sfx ?? []) playSfx(sfx as SfxType)
    if (state.levelUp) playSfx('level_up' as SfxType)
    if (state.lootFound?.length || state.currencyFound) setLoot({ lootFound: state.lootFound, currencyFound: state.currencyFound })
  }, [playAmbient, playMusic, playSfx])

  const play = usePlaySession({
    campaignId, ttsLanguage, onStoryChunk: speakSoFar, onStoryDone: speakRest, onGameState,
    onGame: useCallback((next: GameView) => receiveGame.current(next), []),
    onRuleNote: useCallback((note: RuleNote) => receiveNote.current(note), []),
    onTooLong: useCallback((text: string) => setInput((now) => now || text), [setInput]),
  })
  const { campaign, moment, messages, streaming } = play
  const gameInfo = campaign ? gameOrNull(campaign) : null
  const unknownGame = !!campaign && !gameInfo
  usePageTheme(campaign ? themeOf(campaign) : rememberedTheme(campaignId))
  const ui = gameInfo ? gameUi(gameInfo.id).play : undefined
  const areas = areasOf(ui)
  const rules = useGame(campaignId, hasFeature(gameInfo, 'rule-engine'), play.waitingForLateReply)
  const { game } = rules
  useEffect(() => {
    receiveGame.current = rules.receive
    receiveNote.current = rules.note
  }, [rules.receive, rules.note])

  const currentLocationId = campaign?.current_location_id ?? null
  useEffect(() => {
    const world = useWorldStore.getState()
    world.setCurrentLocationId(currentLocationId)
  }, [currentLocationId])
  useEffect(() => () => useWorldStore.getState().setSelectedLocationId(null), [])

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

  const sendRoll = async () => {
    const text = rollInput.trim()
    if (!text || streaming) return
    const result = Number(text)
    const isResult = Number.isInteger(result) && result >= 1 && result <= 30
    const sent = isResult ? await send(diceDisplay(result)) : await send(text, `[Skill Check Request] ${text}`)
    if (sent) setRollInput('')
  }

  // --- Games with saved rolls ---
  const tell = (from = game) => {
    // A turn that is saved but unanswered is continued, not sent once more.
    if (messages[messages.length - 1]?.role === 'user') void play.retry()
    else if (from) void send([...new Set(whatHappened(from).map((title) => tr(...title)))].join('. '))
  }
  const afterStep = async (step: Promise<GameView | null>) => {
    const before = game
    const after = await step
    if (before && after && shouldTell(before, after)) tell(after)
  }
  const playProps = game && {
    game,
    busy: rules.busy || streaming || play.ending,
    act: (action: Parameters<typeof rules.act>[0]) => void afterStep(rules.act(action)),
    roll: (input: Parameters<typeof rules.roll>[0]) => { playSfx('dice_roll'); void afterStep(rules.roll(input)) },
    leave: () => void rules.leave(),
    tell: () => tell(),
  }

  const begin = () =>
    void send(moment?.kind === 'new' ? tr('Jag är redo. Berättelsen kan börja.', 'I am ready. Let the story begin.') : tr('Jag fortsätter där vi var.', 'I continue from where we were.'))

  // --- Panels and diary ---
  const chapterId = params.get('chapter')
  const chapters = play.sessions.filter((s) => s.ended_at)
  const chapterIndex = chapters.findIndex((s) => s.id === chapterId)
  const chapter = chapterIndex >= 0 ? chapters[chapterIndex] : null

  const openChapter = useCallback((sessionId: string) => {
    setParams({ chapter: sessionId })
    if (!window.matchMedia('(min-width: 48rem)').matches) setPanel(null)
  }, [setParams])
  const closeChapter = useCallback(() => setParams({}), [setParams])

  const openPanel = (next: OpenPanel) => {
    opener.current = document.activeElement as HTMLElement | null
    setPanel(next)
  }
  const closePanel = useCallback(() => {
    setPanel(null)
    setFocusNpcId(null)
    setGoalDraft(null)
    // Back to the word or button that opened the panel.
    requestAnimationFrame(() => opener.current?.isConnected && opener.current.focus())
  }, [])
  const toggleArea = (area: AreaId) => (panel?.area === area ? closePanel() : openPanel(firstTab(areas, area)))

  const openNpc = (npcId: string) => {
    openPanel({ area: 'world', tab: 'npcs' })
    setFocusNpcId(npcId)
  }
  const openLocation = (locationId: string) => {
    useWorldStore.getState().setSelectedLocationId(locationId)
    openPanel({ area: 'world', tab: 'locations' })
  }

  const endSession = async (read: boolean) => {
    const ended = await play.end()
    if (!ended) return
    stop()
    stopAudio()
    setPanel(null)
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

  return (
    <div className="flex h-[var(--app-height,100dvh)] flex-col overflow-hidden">
      <SceneHeader
        showHealth={!ui}
        campaign={campaign}
        moment={moment}
        canEnd={!!play.session && messages.length > 0 && !streaming}
        ending={play.ending}
        onEnd={() => void endSession(true)}
        onOpenHealth={() => openPanel({ area: 'character', tab: 'status' })}
        onOpenAudio={() => openPanel({ area: 'settings', tab: 'audio' })}
        speech={{
          enabled: speechEnabled, speaking, paused, pause, resume, stop,
          toggle: () => useSpeechStore.getState().setEnabled(!speechEnabled),
        }}
      />

      {ui && game && <Suspense fallback={null}><ui.Status game={game} onOpen={() => openPanel(firstTab(areas, 'character'))} /></Suspense>}

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <AreaNav areas={areas} inCombat={ui ? !!game?.survivor.encounter : inCombat} active={panel?.area ?? null} onSelect={toggleArea} />

        <main className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          {chapter && campaign ? (
            <ChapterReader
              key={chapter.id}
              campaign={campaign}
              session={chapter}
              number={chapters.length - chapterIndex}
              onClose={closeChapter}
              onPrevious={chapters[chapterIndex + 1] ? () => openChapter(chapters[chapterIndex + 1].id) : undefined}
              onNext={chapterIndex > 0 ? () => openChapter(chapters[chapterIndex - 1].id) : undefined}
              onOpenNpc={openNpc}
              onOpenLocation={openLocation}
              onOpenChapter={openChapter}
              onAddGoal={(text) => { setGoalDraft(text); openPanel({ area: 'diary', tab: 'goals' }) }}
              onSpeak={speechEnabled ? speakNow : undefined}
            />
          ) : (
            <>
              {campaign && (
                <SceneImage
                  campaign={campaign}
                  src={moment?.place?.imageUrl ?? null}
                  size={messages.length < 2 ? 'large' : messages.length < 6 ? 'small' : 'none'}
                  beside={!panel}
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
                    messages={messages}
                    streaming={streaming}
                    characterName={campaign.character_name}
                    speechEnabled={speechEnabled}
                    onSpeak={speakNow}
                    waitingForLateReply={play.waitingForLateReply}
                    unanswered={play.unanswered}
                    onRetry={() => void play.retry()}
                  />
                ) : (
                  <SceneIntro campaign={campaign} moment={moment} disabled={streaming} onBegin={begin} onReadDiary={openChapter} />
                )}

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

                {rules.notice && (
                  <div role="alert" className="flex items-start gap-3 border-t border-gold/40 bg-dark-navy px-4 py-2 text-base text-parchment md:px-10">
                    <span className="flex-1">{tr(...rules.notice.text)}{rules.notice.page != null && ` ${tr('Se s.', 'See p.')} ${rules.notice.page}.`}</span>
                    {ui && !game && <Button size="sm" variant="outline" onClick={() => { rules.dismiss(); void rules.reload() }}>{tr('Försök igen', 'Try again')}</Button>}
                    <button onClick={rules.dismiss} className="rounded p-0.5 focus-ring" aria-label={tr('Stäng meddelandet', 'Dismiss message')}><X className="h-4 w-4" aria-hidden="true" /></button>
                  </div>
                )}
                {ui && playProps && <Suspense fallback={null}><ui.Tray {...playProps} /></Suspense>}

                {campaign && moment && (
                  <PlayerInput
                    manualRoll={!ui}
                    input={input}
                    onInputChange={setInput}
                    onSend={() => void say()}
                    rollInput={rollInput}
                    onRollInputChange={setRollInput}
                    onRollSend={() => void sendRoll()}
                    pendingRoll={pendingRoll}
                    suggestions={play.suggestions}
                    streaming={streaming || play.ending}
                    sttLang={sttLang}
                    onSttTranscript={(text) => setInput((now) => (now.trim() ? `${now.trimEnd()} ${text}` : text))}
                  />
                )}
              </div>
            </>
          )}
        </main>

        {panel && campaign && (
          <AreaPanel areas={areas} panel={panel} onChange={(next) => { setFocusNpcId(null); setGoalDraft(null); setPanel(next) }} onClose={closePanel}>
            {ui && playProps && !(panel.tab in SHARED_TABS) && <Suspense fallback={null}><ui.Panel {...playProps} tab={panel.tab} /></Suspense>}
            {(panel.tab === 'sheet' || panel.tab === 'survivor') && <CharacterImage key={campaignId} campaignId={campaignId} name={campaign.character_name} />}
            {panel.tab === 'sheet' && <CharacterPanel campaignId={campaignId} />}
            {panel.tab === 'inventory' && <InventoryTab campaignId={campaignId} />}
            {panel.tab === 'companions' && <SidekickTab campaignId={campaignId} partyLevel={campaign.character_level} />}
            {panel.tab === 'status' && <GameStatePanel campaign={campaign} />}

            {panel.tab === 'chapters' && <ChapterList sessions={play.sessions} currentId={chapterId} onRead={openChapter} />}
            {panel.tab === 'quests' && <QuestTab campaignId={campaignId} />}
            {panel.tab === 'goals' && <GoalsTab key={goalDraft} campaignId={campaignId} draft={goalDraft} />}
            {panel.tab === 'notes' && <NotesTab campaignId={campaignId} compact />}

            {panel.tab === 'locations' && <LocationList campaignId={campaignId} sessionId={play.session?.id ?? null} newSince={play.sessions[0]?.started_at ?? null} />}
            {panel.tab === 'npcs' && <NpcTab key={focusNpcId} campaignId={campaignId} focusId={focusNpcId} onOpenChapter={openChapter} />}
            {panel.tab === 'factions' && <ReputationPanel campaignId={campaignId} />}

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
            {panel.tab === 'audio' && <AudioMixer />}
            {panel.tab === 'memory' && <MemoryTab campaignId={campaignId} />}
            {panel.tab === 'library' && <PdfLibrary campaignId={campaignId} userId={userId} />}
          </AreaPanel>
        )}
      </div>
    </div>
  )
}
