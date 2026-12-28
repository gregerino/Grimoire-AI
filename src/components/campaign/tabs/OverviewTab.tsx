import { useState, useEffect, useCallback } from 'react'
import { Shield, Swords, MapPin, ScrollText, RefreshCw, Loader2, Link, Unlink, ExternalLink } from 'lucide-react'
import { getCharacterSheet, syncCharacterFromDndb, deleteCharacterSheet } from '@/lib/api'
import { openDndbSheet } from '@/lib/dndb-window'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import type { Campaign } from '@/types/database'
import { gameOrNull, hasFeature } from '@/games/registry'
import { classLabel, useTr } from '@/lib/i18n'
import { CLASSES } from '@/games/last-standing/data'

interface Props {
  campaign: Campaign
}

export function OverviewTab({ campaign }: Props) {
  const tr = useTr()
  const isDnd = hasFeature(gameOrNull(campaign), 'dnd-sheet')
  const role = CLASSES.find((c) => c.label[1] === campaign.character_class)
  const [dndbId, setDndbId] = useState<string | null>(null)
  const [loadingSheet, setLoadingSheet] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [showLinkInput, setShowLinkInput] = useState(false)
  const [showUnlinkConfirm, setShowUnlinkConfirm] = useState(false)
  const [dndbUrl, setDndbUrl] = useState('')
  const [error, setError] = useState<string | null>(null)

  const fetchDndbStatus = useCallback(async () => {
    if (!isDnd) return
    setLoadingSheet(true)
    try {
      const { character } = await getCharacterSheet(campaign.id)
      setDndbId(character?.dndbeyondId ?? null)
    } catch {
      setDndbId(null)
    }
    setLoadingSheet(false)
  }, [campaign.id, isDnd])

  useEffect(() => {
    fetchDndbStatus()
  }, [fetchDndbStatus])

  const handleSync = async (url?: string) => {
    const syncUrl = url || dndbUrl.trim()
    if (!syncUrl && !dndbId) return
    setSyncing(true)
    setError(null)
    try {
      const { character } = await syncCharacterFromDndb(campaign.id, syncUrl || dndbId!)
      setDndbId(character?.dndbeyondId ?? null)
      setShowLinkInput(false)
      setDndbUrl('')
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Synkningen misslyckades', 'Sync failed'))
    }
    setSyncing(false)
  }

  const handleUnlink = async () => {
    try {
      await deleteCharacterSheet(campaign.id)
      setDndbId(null)
      setShowUnlinkConfirm(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Kopplingen kunde inte tas bort', 'The link could not be removed'))
    }
  }

  return (
    <div className="space-y-6">
      {/* Character card */}
      <div className="rounded-xl border border-navy bg-dark-navy p-5">
        <h3 className="mb-4 text-sm font-medium uppercase tracking-wider text-gold">{tr('Karaktär', 'Character')}</h3>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat
            icon={<Shield className="h-4 w-4 text-gold" />}
            label={tr('Namn', 'Name')}
            value={campaign.character_name || '—'}
          />
          <Stat
            icon={<Swords className="h-4 w-4 text-gold" />}
            label={tr('Klass', 'Class')}
            value={(isDnd ? campaign.character_class && classLabel(campaign.character_class, tr) : role ? tr(...role.label) : campaign.character_class) || '—'}
          />
          {isDnd && <Stat
            icon={<ScrollText className="h-4 w-4 text-gold" />}
            label={tr('Nivå', 'Level')}
            value={String(campaign.character_level)}
          />}
          <Stat
            icon={<MapPin className="h-4 w-4 text-gold" />}
            label={tr('Värld', 'Setting')}
            value={campaign.setting || '—'}
          />
        </div>
      </div>

      {/* D&D Beyond sync */}
      {isDnd && !loadingSheet && (
        <div className="rounded-xl border border-navy bg-dark-navy p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-medium uppercase tracking-wider text-gold">
              D&D Beyond
            </h3>
            {dndbId && (
              <span className="flex items-center gap-1.5 text-xs text-green-400">
                <span className="h-1.5 w-1.5 rounded-full bg-green-400" />
                {tr('Synkad', 'Synced')}
              </span>
            )}
          </div>

          {dndbId ? (
            <div className="space-y-3">
              <p className="text-xs text-gray-400">
                {tr('Karaktären är kopplad till D&D Beyond (ID:', 'The character is linked to D&D Beyond (ID:')} {dndbId}).
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => handleSync(dndbId)}
                  disabled={syncing}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gold/20 border border-gold/30 px-3 py-2 text-xs text-gold transition-colors hover:bg-gold/30 disabled:opacity-50"
                >
                  {syncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  {syncing ? tr('Synkar', 'Syncing') : tr('Synka igen', 'Sync again')}
                </button>
                <button
                  onClick={() => openDndbSheet(dndbId!)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-navy px-3 py-2 text-xs text-gray-400 transition-colors hover:border-gray-500 hover:text-gray-300"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {tr('Öppna på D&D Beyond', 'Open on D&D Beyond')}
                </button>
                <button
                  onClick={() => setShowUnlinkConfirm(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-navy px-3 py-2 text-xs text-gray-400 transition-colors hover:border-red-500/30 hover:text-red-400"
                >
                  <Unlink className="h-3.5 w-3.5" />
                  {tr('Ta bort kopplingen', 'Remove the link')}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {!showLinkInput ? (
                <div className="text-center py-2">
                  <Link className="mx-auto mb-2 h-6 w-6 text-gray-600" />
                  <p className="mb-3 text-xs text-gray-500">
                    {tr('Ingen karaktär är kopplad. Koppla en från D&D Beyond för att hämta egenskaper, besvärjelser och utrustning.', 'No character is linked. Link one from D&D Beyond to import stats, spells and equipment.')}
                  </p>
                  <button
                    onClick={() => setShowLinkInput(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-gold/20 border border-gold/30 px-4 py-2 text-xs text-gold transition-colors hover:bg-gold/30"
                  >
                    <Link className="h-3.5 w-3.5" />
                    {tr('Koppla D&D Beyond', 'Link D&D Beyond')}
                  </button>
                </div>
              ) : (
                <div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="dndbeyond.com/characters/12345"
                      value={dndbUrl}
                      onChange={(e) => setDndbUrl(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleSync()}
                      className="flex-1 rounded-lg border border-navy bg-navy/50 px-3 py-2 text-sm text-parchment placeholder-gray-600 outline-none focus:border-gold/50 focus-ring"
                    />
                    <button
                      onClick={() => handleSync()}
                      disabled={syncing || !dndbUrl.trim()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-gold/20 border border-gold/30 px-3 py-2 text-sm text-gold transition-colors hover:bg-gold/30 disabled:opacity-50"
                    >
                      {syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                      {syncing ? tr('Synkar', 'Syncing') : tr('Synka', 'Sync')}
                    </button>
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <p className="text-xs text-gray-600">
                      {tr('Karaktären måste vara ”Public” på D&D Beyond', 'The character must be “Public” on D&D Beyond')}
                    </p>
                    <button
                      onClick={() => { setShowLinkInput(false); setDndbUrl(''); setError(null) }}
                      className="text-xs text-gray-500 hover:text-gray-400"
                    >
                      {tr('Avbryt', 'Cancel')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
        </div>
      )}

      {/* Description */}
      {campaign.description && (
        <div className="rounded-xl border border-navy bg-dark-navy p-5">
          <h3 className="mb-2 text-sm font-medium uppercase tracking-wider text-gold">
            {tr('Beskrivning', 'Description')}
          </h3>
          <p className="text-sm leading-relaxed text-gray-400">{campaign.description}</p>
        </div>
      )}

      {/* Stats row */}
      <div className={`grid gap-4 ${isDnd ? 'grid-cols-3' : 'grid-cols-2'}`}>
        {isDnd && <div className="rounded-xl border border-navy bg-dark-navy p-4 text-center">
          <div className="text-2xl font-bold text-parchment">{campaign.character_level}</div>
          <div className="text-xs text-gray-500">{tr('Nivå', 'Level')}</div>
        </div>}
        <div className="rounded-xl border border-navy bg-dark-navy p-4 text-center">
          <div className="text-2xl font-bold text-parchment">{{ active: tr('Pågår', 'Active'), paused: tr('Pausad', 'Paused'), completed: tr('Avslutad', 'Finished') }[campaign.status]}</div>
          <div className="text-xs text-gray-500">{tr('Status', 'Status')}</div>
        </div>
        <div className="rounded-xl border border-navy bg-dark-navy p-4 text-center">
          <div className="text-2xl font-bold text-parchment">
            {new Date(campaign.created_at).toLocaleDateString()}
          </div>
          <div className="text-xs text-gray-500">{tr('Började', 'Started')}</div>
        </div>
      </div>

      <ConfirmDialog
        open={showUnlinkConfirm}
        title={tr('Ta bort kopplingen', 'Remove the link')}
        message={tr('Karaktärsbladet och kopplingen till D&D Beyond tas bort. Du kan koppla en ny karaktär efteråt.', 'The character sheet and the link to D&D Beyond are removed. You can link a new character afterwards.')}
        confirmLabel={tr('Ta bort', 'Delete')}
        danger
        onConfirm={handleUnlink}
        onCancel={() => setShowUnlinkConfirm(false)}
      />
    </div>
  )
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-start gap-2">
      <div className="mt-0.5">{icon}</div>
      <div>
        <div className="text-xs text-gray-500">{label}</div>
        <div className="text-sm font-medium text-parchment">{value}</div>
      </div>
    </div>
  )
}
