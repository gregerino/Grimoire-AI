import { motion } from 'framer-motion'
import { Flame, Skull, Swords, Ghost } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import type { CampaignSetting, Difficulty } from '@/stores/onboardingStore'
import { useTr } from '@/lib/i18n'

interface Props {
  setting: CampaignSetting | null
  difficulty: Difficulty
  campaignName: string
  onUpdate: (data: { setting?: CampaignSetting; difficulty?: Difficulty; campaignName?: string }) => void
  onNext: () => void
  onBack: () => void
  onSkip: () => void
}

type Text = [sv: string, en: string]

const settings: { id: CampaignSetting; label: Text; description: Text; icon: typeof Flame }[] = [
  {
    id: 'high-fantasy',
    label: ['High Fantasy', 'High Fantasy'],
    description: ['Episka äventyr med magi, drakar och legendariska hjältar.', 'Epic adventures with magic, dragons and legendary heroes.'],
    icon: Flame,
  },
  {
    id: 'dark-fantasy',
    label: ['Dark Fantasy', 'Dark Fantasy'],
    description: ['En dyster värld där moralen är grå och hopp är sällsynt.', 'A grim world of grey morals where hope is rare.'],
    icon: Skull,
  },
  {
    id: 'sword-and-sorcery',
    label: ['Sword & Sorcery', 'Sword & Sorcery'],
    description: ['Råa äventyr drivna av svärdsklang och farlig trolldom.', 'Raw adventures of clashing swords and dangerous sorcery.'],
    icon: Swords,
  },
  {
    id: 'horror',
    label: ['Skräck', 'Horror'],
    description: ['Skräckfylld stämning. Mörka hemligheter och okänd fara.', 'Dread, dark secrets and unknown danger.'],
    icon: Ghost,
  },
]

const difficulties: { id: Difficulty; label: Text; description: Text }[] = [
  { id: 'narrative', label: ['Berättande', 'Narrative'], description: ['Fokus på historia. Nådigt med regler.', 'Focus on the story. Lenient rules.'] },
  { id: 'normal', label: ['Normal', 'Normal'], description: ['Balanserat äventyr med konsekvenser.', 'A balanced adventure with consequences.'] },
  { id: 'hardcore', label: ['Hardcore', 'Hardcore'], description: ['Varje val har vikt. Döden är permanent.', 'Every choice matters. Death is permanent.'] },
]

const container = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08 } },
}

const item = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.4 } },
}

export function CampaignStep({ setting, difficulty, campaignName, onUpdate, onNext, onBack, onSkip }: Props) {
  const tr = useTr()
  return (
    <motion.div
      initial={{ opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -40 }}
      transition={{ duration: 0.4 }}
      className="max-w-2xl mx-auto px-6 py-8"
    >
      <h2 className="font-display text-2xl font-bold text-parchment mb-2">
        {tr('Skapa din kampanj', 'Create your campaign')}
      </h2>
      <p className="font-body text-stone mb-8">
        {tr('Välj den värld du vill utforska.', 'Choose the world you want to explore.')}
      </p>

      <div className="space-y-8">
        <Input
          label={tr('Kampanjens namn', 'Campaign name')}
          placeholder={tr('Till exempel The Curse of Strahd', 'For example The Curse of Strahd')}
          value={campaignName}
          onChange={(e) => onUpdate({ campaignName: e.target.value })}
        />

        <div>
          <label className="block text-sm font-medium text-parchment-dark font-ui mb-3">
            {tr('Värld', 'Setting')}
          </label>
          <motion.div
            variants={container}
            initial="hidden"
            animate="show"
            className="grid grid-cols-2 gap-3"
          >
            {settings.map((s) => {
              const Icon = s.icon
              const selected = setting === s.id
              return (
                <motion.button
                  key={s.id}
                  variants={item}
                  type="button"
                  onClick={() => onUpdate({ setting: s.id })}
                  className={`
                    flex flex-col items-start gap-2 rounded-xl border p-4 text-left
                    transition-all duration-200 ease-smooth cursor-pointer
                    ${selected
                      ? 'border-gold/50 bg-gold/5 shadow-glow-gold'
                      : 'border-navy bg-dark-navy hover:border-mist'
                    }
                  `}
                >
                  <div className="flex items-center gap-2">
                    <Icon className={`h-5 w-5 ${selected ? 'text-gold' : 'text-stone'}`} />
                    <span className={`font-display text-sm font-semibold ${selected ? 'text-parchment' : 'text-parchment-dark'}`}>
                      {tr(...s.label)}
                    </span>
                  </div>
                  <span className="font-body text-xs text-stone leading-relaxed">
                    {tr(...s.description)}
                  </span>
                </motion.button>
              )
            })}
          </motion.div>
        </div>

        <div>
          <label className="block text-sm font-medium text-parchment-dark font-ui mb-3">
            {tr('Svårighetsgrad', 'Difficulty')}
          </label>
          <div className="flex gap-3">
            {difficulties.map((d) => {
              const selected = difficulty === d.id
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onUpdate({ difficulty: d.id })}
                  className={`
                    flex-1 rounded-lg border p-3 text-left
                    transition-all duration-200 ease-smooth cursor-pointer
                    ${selected
                      ? 'border-gold/50 bg-gold/5'
                      : 'border-navy bg-dark-navy hover:border-mist'
                    }
                  `}
                >
                  <span className={`block font-ui text-sm font-semibold ${selected ? 'text-parchment' : 'text-parchment-dark'}`}>
                    {tr(...d.label)}
                  </span>
                  <span className="block font-body text-xs text-stone mt-0.5">{tr(...d.description)}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      <div className="mt-10 flex items-center justify-between">
        <Button variant="ghost" onClick={onBack}>
          {tr('Tillbaka', 'Back')}
        </Button>
        <div className="flex gap-3">
          <Button variant="ghost" onClick={onSkip} className="text-stone">
            {tr('Hoppa över', 'Skip')}
          </Button>
          <Button onClick={onNext} disabled={!setting}>
            {tr('Fortsätt', 'Continue')}
          </Button>
        </div>
      </div>
    </motion.div>
  )
}
