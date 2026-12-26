import { useState } from 'react'
import { motion } from 'framer-motion'
import { ExternalLink, UserCircle, Shield, Heart, Swords } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useTr } from '@/lib/i18n'

interface Props {
  onFinish: () => void
  onBack: () => void
  onSkip: () => void
}

interface CharacterPreview {
  name: string
  class: string
  level: number
  race: string
}

export function CharacterStep({ onFinish, onBack, onSkip }: Props) {
  const tr = useTr()
  const [synced, setSynced] = useState<CharacterPreview | null>(null)
  const [syncing, setSyncing] = useState(false)

  const handleSync = async () => {
    setSyncing(true)
    await new Promise((r) => setTimeout(r, 1500))
    setSynced({
      name: 'Thorn Blackwood',
      class: 'Ranger',
      level: 5,
      race: 'Half-Elf',
    })
    setSyncing(false)
  }

  return (
    <motion.div
      initial={{ opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -40 }}
      transition={{ duration: 0.4 }}
      className="max-w-2xl mx-auto px-6 py-8"
    >
      <h2 className="font-display text-2xl font-bold text-parchment mb-2">
        {tr('Din karaktär', 'Your character')}
      </h2>
      <p className="font-body text-stone mb-8">
        {tr('Koppla din karaktär från D&D Beyond eller skapa en i kampanjen.', 'Link your character from D&D Beyond or create one in the campaign.')}
      </p>

      {!synced ? (
        <div className="space-y-4">
          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="
              w-full flex items-center gap-4 rounded-xl border border-navy bg-dark-navy p-5
              hover:border-mist transition-all duration-200 cursor-pointer
              disabled:opacity-60 disabled:cursor-wait
            "
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-blood/20 text-blood-light">
              <ExternalLink className="h-6 w-6" />
            </div>
            <div className="text-left">
              <p className="font-ui text-sm font-semibold text-parchment">
                {syncing ? tr('Synkar', 'Syncing') : tr('Synka från D&D Beyond', 'Sync from D&D Beyond')}
              </p>
              <p className="font-body text-xs text-stone">
                {tr('Hämtar karaktären automatiskt', 'Imports the character automatically')}
              </p>
            </div>
            {syncing && (
              <div className="ml-auto h-5 w-5 animate-spin rounded-full border-2 border-gold border-t-transparent" />
            )}
          </button>

          <div className="flex items-center gap-4 text-stone">
            <div className="h-px flex-1 bg-navy" />
            <span className="font-ui text-xs">{tr('eller', 'or')}</span>
            <div className="h-px flex-1 bg-navy" />
          </div>

          <p className="font-body text-sm text-stone text-center">
            {tr('Du kan också skapa karaktären när du börjar spela.', 'You can also create the character when you start playing.')}
          </p>
        </div>
      ) : (
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.3 }}
          className="rounded-xl border border-gold/30 bg-gold/5 p-6"
        >
          <div className="flex items-center gap-4 mb-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-full border border-gold/30 bg-dark-navy">
              <UserCircle className="h-8 w-8 text-gold" />
            </div>
            <div>
              <h3 className="font-display text-lg font-bold text-parchment">{synced.name}</h3>
              <p className="font-body text-sm text-parchment-dark">{synced.race} {synced.class}</p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="flex items-center gap-2 rounded-lg bg-dark-navy/60 p-3">
              <Shield className="h-4 w-4 text-gold-dim" />
              <div>
                <p className="font-ui text-xs text-stone uppercase tracking-wider">{tr('Klass', 'Class')}</p>
                <p className="font-ui text-sm text-parchment">{synced.class}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-lg bg-dark-navy/60 p-3">
              <Heart className="h-4 w-4 text-blood-light" />
              <div>
                <p className="font-ui text-xs text-stone uppercase tracking-wider">{tr('Nivå', 'Level')}</p>
                <p className="font-ui text-sm text-parchment">{synced.level}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-lg bg-dark-navy/60 p-3">
              <Swords className="h-4 w-4 text-mystic-light" />
              <div>
                <p className="font-ui text-xs text-stone uppercase tracking-wider">{tr('Folk', 'Race')}</p>
                <p className="font-ui text-sm text-parchment">{synced.race}</p>
              </div>
            </div>
          </div>
        </motion.div>
      )}

      <div className="mt-10 flex items-center justify-between">
        <Button variant="ghost" onClick={onBack}>
          {tr('Tillbaka', 'Back')}
        </Button>
        <div className="flex gap-3">
          <Button variant="ghost" onClick={onSkip} className="text-stone">
            {tr('Hoppa över', 'Skip')}
          </Button>
          <Button onClick={onFinish}>
            {synced ? tr('Skapa kampanjen', 'Create the campaign') : tr('Fortsätt utan karaktär', 'Continue without a character')}
          </Button>
        </div>
      </div>
    </motion.div>
  )
}
