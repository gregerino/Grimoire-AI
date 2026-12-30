import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { BackgroundPicker } from '@/components/settings/BackgroundPicker'
import { DICE_SPEED_KEY, type DiceSpeed } from '@/components/dice/timeline'
import { HowToGuide } from '@/components/HowToGuide'
import { Button } from '@/components/ui/Button'
import { LanguageSelect } from '@/components/ui/LanguageSelect'
import { gameOrNull, hasFeature } from '@/games/registry'
import { useLocal } from '@/hooks/useLocal'
import { useTr } from '@/lib/i18n'
import type { AiProvider, Campaign } from '@/types/database'

interface Props {
  campaign: Campaign
  canChooseModel: boolean
  onProviderChange: (provider: AiProvider) => void
  canEnd: boolean
  onNewSession: () => void
}

function Setting({ title, help, children }: { title: string; help?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-4">
      <div className="min-w-0 flex-1 basis-40">
        <p className="text-base text-parchment">{title}</p>
        {help && <p className="text-sm text-stone">{help}</p>}
      </div>
      {children}
    </div>
  )
}

export function GameSettings({ campaign, canChooseModel, onProviderChange, canEnd, onNewSession }: Props) {
  const tr = useTr()
  const game = gameOrNull(campaign)
  const isDnd = hasFeature(game, 'dnd-sheet')
  const [dice, setDice] = useLocal<DiceSpeed>(DICE_SPEED_KEY, 'normal')
  const [showHelp, setShowHelp] = useState(false)

  return (
    <div className="-mt-4 divide-y divide-navy">
      {game && <Setting title={game.name} help={[game.rulesets.find((r) => r.id === campaign.ruleset_version)?.name ?? game.rulesets[0].name, ...game.optionalRules.filter((r) => campaign.game_settings?.rules?.includes(r.id)).map((r) => tr(...r.name))].join(', ')}>{null}</Setting>}
      <Setting title={tr('Språk i menyer', 'Menu language')} help={tr('Berättelsen fortsätter på kampanjens språk.', 'The story continues in the language of the campaign.')}>
        <LanguageSelect />
      </Setting>
      {canChooseModel && (
        <Setting title={tr('AI-modell', 'AI model')}>
          <select
            value={campaign.ai_provider}
            onChange={(e) => onProviderChange(e.target.value as AiProvider)}
            aria-label={tr('AI-modell', 'AI model')}
            className="rounded-md border border-navy bg-midnight px-2 py-1.5 text-sm text-parchment focus-ring"
          >
            <option value="claude">Claude</option>
            <option value="openai">GPT-6.3</option>
          </select>
        </Setting>
      )}
      <Setting title={tr('AI och användning', 'AI and usage')} help={tr('Hur mycket text AI:n får med sig, och vad som har använts.', 'How much text the AI gets, and what has been used.')}>
        <Link to="/settings/ai" className="rounded-md text-sm text-gold underline-offset-4 hover:underline focus-ring">{tr('Öppna', 'Open')}</Link>
      </Setting>
      <Setting title={tr('Tärningsanimationer', 'Dice animations')} help={tr('Utan animation visas resultatet direkt.', 'Without animation the result is shown at once.')}>
        <select
          value={dice}
          onChange={(e) => setDice(e.target.value as DiceSpeed)}
          aria-label={tr('Tärningsanimationer', 'Dice animations')}
          className="rounded-md border border-navy bg-midnight px-2 py-1.5 text-sm text-parchment focus-ring"
        >
          <option value="normal">{tr('Normal', 'Normal')}</option>
          <option value="fast">{tr('Snabb', 'Fast')}</option>
          <option value="off">{tr('Av', 'Off')}</option>
        </select>
      </Setting>
      {isDnd && <Setting title={tr('Bakgrundsbild', 'Background')} help={tr('Visas när platsen saknar egen bild.', 'Shown when the place has no picture.')}>
        <BackgroundPicker />
      </Setting>}
      <Setting title={tr('Ny session', 'New session')} help={tr(`Skriver in den pågående sessionen i ${isDnd ? 'dagboken' : 'journalen'} och börjar på en tom sida.`, `Writes the current session into the ${isDnd ? 'diary' : 'journal'} and starts on an empty page.`)}>
        <Button size="sm" variant="outline" disabled={!canEnd} onClick={onNewSession}>{tr('Börja ny', 'Start new')}</Button>
      </Setting>
      <Setting title={tr('Kampanj', 'Campaign')} help={isDnd ? tr('Redigera, koppla D&D Beyond eller radera.', 'Edit, link D&D Beyond or delete.') : tr('Redigera eller radera.', 'Edit or delete.')}>
        <Link to={`/campaign/${campaign.id}`} className="rounded-md text-sm text-gold underline-offset-4 hover:underline focus-ring">{tr('Öppna översikten', 'Open overview')}</Link>
      </Setting>
      <Setting title={tr('Regelböcker', 'Rulebooks')}>
        <Link to="/rulebooks" className="rounded-md text-sm text-gold underline-offset-4 hover:underline focus-ring">{tr('Öppna', 'Open')}</Link>
      </Setting>
      <Setting title={tr('Hur man spelar', 'How to play')}>
        <Button size="sm" variant="ghost" onClick={() => setShowHelp(true)}>{tr('Visa', 'Show')}</Button>
      </Setting>
      <HowToGuide game={game} open={showHelp} onClose={() => setShowHelp(false)} />
    </div>
  )
}
