import type { NextFunction, Request, Response } from 'express'
import { supabaseAdmin } from './supabase-admin'

// The server uses the service role, which bypasses row level security. These
// checks are therefore what keeps one player's campaigns from another's.

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

/** The verified caller. Never take a user id from the request itself. */
export const callerId = (res: Response): string => res.locals.userId

/** The row that `ownedRow` looked up for the route's id. */
export const ownedCampaignId = (res: Response): string => res.locals.row.campaign_id

const unauthorized = (res: Response) => void res.status(401).json({ error: '401 Unauthorized' })
// The same answer whether something is missing or belongs to someone else.
const notFound = (res: Response) => void res.status(404).json({ error: '404 Not Found' })
const unavailable = (res: Response) => void res.status(503).json({ error: '503 Service Unavailable' })

async function findRow(table: string, id: unknown): Promise<Record<string, unknown> | null> {
  if (typeof id !== 'string' || !UUID.test(id)) return null
  const { data, error } = await supabaseAdmin.from(table).select('*').eq('id', id).maybeSingle()
  if (error) throw new Error(`Could not check ownership: ${error.message}`)
  return data
}

const ownsCampaign = async (userId: string, campaignId: unknown) =>
  (await findRow('campaigns', campaignId))?.user_id === userId

/**
 * Runs before every API route. Requires a signed-in caller, and that any
 * campaign_id or session_id in the body is theirs.
 */
export async function requireUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = req.headers.authorization?.match(/^Bearer\s+(\S+)$/i)?.[1]
  if (!token) return unauthorized(res)

  const { data, error } = await supabaseAdmin.auth.getUser(token)
  if (!data.user) {
    // An unreachable login service is not the player's fault.
    const rejected = error?.status !== undefined && error.status >= 400 && error.status < 500
    return rejected ? unauthorized(res) : unavailable(res)
  }
  const userId = data.user.id
  res.locals.userId = userId

  // Rows are written from the body, so a list could hide a campaign_id.
  if (Array.isArray(req.body)) return void res.status(400).json({ error: 'Expected an object' })
  const { campaign_id: campaignId, session_id: sessionId } = (req.body ?? {}) as Record<string, unknown>

  if (campaignId != null && !(await ownsCampaign(userId, campaignId))) return notFound(res)
  if (sessionId != null) {
    const session = await findRow('sessions', sessionId)
    if (!session) return notFound(res)
    const allowed = campaignId != null ? session.campaign_id === campaignId : await ownsCampaign(userId, session.campaign_id)
    if (!allowed) return notFound(res)
  }
  next()
}

type ParamHandler = (req: Request, res: Response, next: NextFunction, value: string) => Promise<void>

/** For `router.param('campaignId', ownedCampaign)`. */
export const ownedCampaign: ParamHandler = async (_req, res, next, id) => {
  if (!(await ownsCampaign(callerId(res), id))) return notFound(res)
  next()
}

/** For `router.param('id', ownedRow('npcs'))`: the row must belong to the caller. */
export const ownedRow = (table: string): ParamHandler => async (_req, res, next, id) => {
  const row = await findRow(table, id)
  const owned = row && (row.campaign_id ? await ownsCampaign(callerId(res), row.campaign_id) : row.user_id === callerId(res))
  if (!owned) return notFound(res)
  res.locals.row = row
  next()
}

// The characters sanitizeFilename in src/lib/api.ts leaves in a name. The path
// ends up in a URL, where "%2e%2e", "\\" or a tab could turn into "..".
const SAFE_SEGMENT = /^\w[\w .()-]*$/

/** Uploads live in a folder named after the user; see the storage policies in migration 002. */
export function isOwnFile(userId: string, path: unknown): path is string {
  if (typeof path !== 'string') return false
  const [owner, ...rest] = path.split('/')
  return owner === userId && rest.length > 0 && rest.every((segment) => SAFE_SEGMENT.test(segment))
}
