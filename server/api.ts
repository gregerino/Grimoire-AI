import { Router } from 'express'
import { requireUser } from './lib/auth'
import { pdfRoutes } from './routes/pdf'
import { ragRoutes } from './routes/rag'
import { chatRoutes } from './routes/chat'
import { sessionRoutes } from './routes/session'
import { characterRoutes } from './routes/character'
import { oracleRoutes } from './routes/oracle'
import { npcRoutes } from './routes/npc'
import { ttsRoutes } from './routes/tts'
import { imageRoutes } from './routes/image'
import { locationRoutes } from './routes/location'
import { factionRoutes } from './routes/faction'
import { travelRoutes } from './routes/travel'
import { memoryRoutes } from './routes/memory'
import { tavernRoutes } from './routes/tavern'
import { lootRoutes } from './routes/loot'
import { rulebookRoutes } from './routes/rulebook'
import { sidekickRoutes } from './routes/sidekick'
import { storyRoutes } from './routes/story'
import { gameRoutes } from './routes/game'
import { journalRoutes } from './routes/journal'
import { partyRoutes } from './routes/party'
import { aiRoutes } from './routes/ai'

/** Everything under /api, shared by the local server and Vercel. */
export const api = Router()

api.get('/health', (_req, res) => {
  res.json({ status: 'ok' })
})

// Every route below this line needs a signed-in player. Routes that take an id
// in the path also check who owns it, with router.param in each file.
api.use(requireUser)

api.use('/pdf', pdfRoutes)
api.use('/rag', ragRoutes)
api.use('/chat', chatRoutes)
api.use('/session', sessionRoutes)
api.use('/character', characterRoutes)
api.use('/oracle', oracleRoutes)
api.use('/npc', npcRoutes)
api.use('/tts', ttsRoutes)
api.use('/image', imageRoutes)
api.use('/location', locationRoutes)
api.use('/faction', factionRoutes)
api.use('/travel', travelRoutes)
api.use('/memory', memoryRoutes)
api.use('/tavern', tavernRoutes)
api.use('/loot', lootRoutes)
api.use('/rulebook', rulebookRoutes)
api.use('/sidekick', sidekickRoutes)
api.use('/story', storyRoutes)
api.use('/game', gameRoutes)
api.use('/journal', journalRoutes)
api.use('/party', partyRoutes)
api.use('/ai', aiRoutes)
