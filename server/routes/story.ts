import { Router, Request, Response } from 'express'
import { ownedCampaign } from '../lib/auth'
import { loadThreads, toPlayerThreads } from '../services/story-threads'

export const storyRoutes = Router()
storyRoutes.param('campaignId', ownedCampaign)

// GET /api/story/:campaignId/threads — what the player knows about their promises and decisions
storyRoutes.get('/:campaignId/threads', async (req: Request, res: Response) => {
  const campaignId = String(req.params.campaignId)
  res.json({ threads: toPlayerThreads(await loadThreads(campaignId)) })
})
