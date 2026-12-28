import { create } from 'zustand'
import { rememberThemes } from '@/lib/theme'
import { supabase } from '@/lib/supabase'
import type { Campaign } from '@/types/database'

type CampaignEditable = Partial<Pick<Campaign, 'name' | 'description' | 'setting' | 'character_name' | 'character_class' | 'dm_notes' | 'status'>>

interface CampaignState {
  campaigns: Campaign[]
  loading: boolean
  error: boolean
  fetchCampaigns: () => Promise<void>
  /** `game` holds the columns from migration 019. A D&D campaign can do without them. */
  createCampaign: (
    campaign: Pick<Campaign, 'name' | 'description' | 'setting' | 'character_name' | 'character_class' | 'dm_notes'> & Partial<Pick<Campaign, 'id' | 'character_level'>>,
    game?: Pick<Campaign, 'system_id' | 'ruleset_version' | 'schema_version' | 'game_settings'>,
  ) => Promise<Campaign | null>
  addCampaign: (campaign: Campaign) => void
  updateCampaign: (id: string, updates: CampaignEditable) => Promise<Campaign | null>
  deleteCampaign: (id: string) => Promise<void>
}

export const useCampaignStore = create<CampaignState>((set, get) => ({
  campaigns: [],
  loading: false,
  error: false,

  fetchCampaigns: async () => {
    set({ loading: true })
    const { data, error } = await supabase
      .from('campaigns')
      .select('*')
      .order('updated_at', { ascending: false })

    if (!error && data) {
      set({ campaigns: data as Campaign[] })
      rememberThemes(data as Campaign[])
    }
    set({ loading: false, error: !!error })
  },

  createCampaign: async (campaign, game) => {
    const insert = (row: object) => supabase.from('campaigns').insert(row).select().single()
    const row = { character_level: 1, status: 'active', ...campaign }
    let { data, error } = await insert({ ...row, ...game })
    // Before the migration there is only D&D, and the columns are missing.
    if (error?.code === 'PGRST204' && (!game || game.system_id === 'dnd')) ({ data, error } = await insert(row))
    if (error || !data) return null
    get().addCampaign(data as Campaign)
    return data as Campaign
  },

  addCampaign: (campaign) => {
    rememberThemes([campaign])
    set({ campaigns: [campaign, ...get().campaigns.filter((c) => c.id !== campaign.id)] })
  },

  updateCampaign: async (id, updates) => {
    const { data, error } = await supabase
      .from('campaigns')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single()

    if (!error && data) {
      const typed = data as Campaign
      set({ campaigns: get().campaigns.map((c) => (c.id === id ? typed : c)) })
      return typed
    }
    return null
  },

  deleteCampaign: async (id) => {
    const { error } = await supabase.from('campaigns').delete().eq('id', id)
    if (!error) {
      set({ campaigns: get().campaigns.filter((c) => c.id !== id) })
    }
  },
}))
