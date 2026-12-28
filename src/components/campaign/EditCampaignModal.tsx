import { useState, useEffect } from 'react'
import { useCampaignStore } from '@/stores/campaignStore'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Textarea } from '@/components/ui/Textarea'
import { Badge } from '@/components/ui/Badge'
import { DND_CLASSES } from '@/games/dnd/character'
import { gameOrNull, hasFeature } from '@/games/registry'
import type { Campaign } from '@/types/database'
import { useTr } from '@/lib/i18n'

interface Props {
  open: boolean
  campaign: Campaign
  onClose: () => void
  onUpdated?: (campaign: Campaign) => void
}

const STATUSES: Campaign['status'][] = ['active', 'paused', 'completed']
const statusBadgeVariant = {
  active: 'success' as const,
  paused: 'warning' as const,
  completed: 'default' as const,
}

export function EditCampaignModal({ open, campaign, onClose, onUpdated }: Props) {
  const tr = useTr()
  const { updateCampaign } = useCampaignStore()
  const isDnd = hasFeature(gameOrNull(campaign), 'dnd-sheet')
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({
    name: '',
    description: '',
    setting: '',
    character_name: '',
    character_class: '',
    dm_notes: '',
    status: 'active' as Campaign['status'],
    image_generation_enabled: true,
  })

  useEffect(() => {
    if (open) {
      setForm({
        name: campaign.name,
        description: campaign.description ?? '',
        setting: campaign.setting ?? '',
        character_name: campaign.character_name ?? '',
        character_class: campaign.character_class ?? '',
        dm_notes: campaign.dm_notes ?? '',
        status: campaign.status,
        image_generation_enabled: campaign.image_generation_enabled ?? true,
      })
    }
  }, [open, campaign])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.name.trim()) return
    setSaving(true)
    // In other games the character is changed in the game itself.
    const { character_name, character_class, ...common } = form
    const updated = await updateCampaign(campaign.id, isDnd ? { ...common, character_name, character_class } : common)
    setSaving(false)
    if (updated) {
      onUpdated?.(updated)
      onClose()
    }
  }

  const selectClass = 'w-full rounded-lg border border-navy bg-midnight px-3 py-2.5 text-sm text-parchment font-ui placeholder:text-mist transition-colors duration-200 hover:border-mist focus-ring focus:border-gold/50'

  return (
    <Modal open={open} onClose={onClose} title={tr('Redigera kampanj', 'Edit campaign')} size="lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label={tr('Kampanjens namn', 'Campaign name')}
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          required
        />

        <Textarea
          label={tr('Beskrivning', 'Description')}
          rows={2}
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
        />

        <Input
          label={tr('Värld', 'Setting')}
          value={form.setting}
          onChange={(e) => setForm({ ...form, setting: e.target.value })}
        />

        {isDnd && <div className="grid grid-cols-2 gap-4">
          <Input
            label={tr('Karaktärens namn', 'Character name')}
            value={form.character_name}
            onChange={(e) => setForm({ ...form, character_name: e.target.value })}
          />
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-parchment-dark font-ui">{tr('Klass', 'Class')}</label>
            <select
              className={selectClass}
              value={form.character_class}
              onChange={(e) => setForm({ ...form, character_class: e.target.value })}
            >
              <option value="">{tr('Välj', 'Select')}</option>
              {DND_CLASSES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
        </div>}

        <div>
          <Textarea
            label={tr('Instruktioner till spelledaren', isDnd ? 'Instructions for the DM' : 'Instructions for the game master')}
            rows={4}
            placeholder={tr('Till exempel: Håll striderna farliga och taktiska. Mörk ton. Hoppa över långa resor.', 'For example: Keep combat deadly and tactical. Dark tone. Skip long travel.')}
            value={form.dm_notes}
            onChange={(e) => setForm({ ...form, dm_notes: e.target.value })}
          />
          <p className="mt-1 text-xs text-mist">
            {tr('Ton, husregler, tempo och teman som spelledaren ska följa.', 'Tone, house rules, pace and themes the game master should follow.')}
          </p>
        </div>

        <div className="space-y-1.5">
          <label className="block text-sm font-medium text-parchment-dark font-ui">{tr('Status', 'Status')}</label>
          <div className="flex gap-2">
            {STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setForm({ ...form, status: s })}
                className={`transition-all ${form.status === s ? '' : 'opacity-40 hover:opacity-70'}`}
              >
                <Badge variant={statusBadgeVariant[s]} dot>{s}</Badge>
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between rounded-lg border border-navy bg-midnight px-3 py-2.5">
          <div>
            <span className="text-sm font-medium text-parchment-dark font-ui">{tr('Bilder från AI', 'AI pictures')}</span>
            <p className="text-xs text-mist">{tr('Gör det möjligt att skapa bilder av personer och platser', 'Lets you create pictures of people and places')}</p>
          </div>
          <button
            type="button"
            onClick={() => setForm({ ...form, image_generation_enabled: !form.image_generation_enabled })}
            className={`relative h-5 w-9 rounded-full transition-colors ${
              form.image_generation_enabled ? 'bg-gold' : 'bg-navy'
            }`}
          >
            <span
              className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                form.image_generation_enabled ? 'left-[18px]' : 'left-0.5'
              }`}
            />
          </button>
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {tr('Avbryt', 'Cancel')}
          </Button>
          <Button
            type="submit"
            loading={saving}
            disabled={!form.name.trim()}
          >
            {tr('Spara', 'Save')}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
