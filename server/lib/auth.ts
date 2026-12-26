import type { Request, Response } from 'express'
import { supabaseAdmin } from './supabase-admin'

/**
 * Confirms that the caller is signed in and owns the campaign, and returns
 * their user id. Null means the request has been answered. The server uses
 * the service role, which bypasses row level security, so routes that return
 * filtered secrets must check ownership themselves.
 */
export async function requireCampaignOwner(req: Request, res: Response, campaignId: string): Promise<string | null> {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '')
  const user = token ? (await supabaseAdmin.auth.getUser(token)).data.user : null
  if (!user) {
    res.status(401).json({ error: '401 Unauthorized' })
    return null
  }

  const { data: campaign } = await supabaseAdmin
    .from('campaigns')
    .select('id, user_id')
    .eq('id', campaignId)
    .maybeSingle()

  if (!campaign || campaign.user_id !== user.id) {
    // Same answer either way: do not reveal that another user's campaign exists.
    res.status(404).json({ error: '404 Not Found' })
    return null
  }
  return user.id
}
