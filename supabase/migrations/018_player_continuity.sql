-- Player continuity: recaps, story threads, shared memories with people.
--
-- Additive only. Existing rows are not changed, and the app keeps working if
-- this has not been run yet (recaps, threads and suggestions are then absent).
--
-- To undo, run supabase/rollbacks/018_player_continuity_down.sql.

-- ── Short recap written when a session ends ─────────────────
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS recap TEXT;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS open_question TEXT;

-- ── Action suggestions, kept with the reply they belong to ──
ALTER TABLE messages ADD COLUMN IF NOT EXISTS suggested_actions JSONB NOT NULL DEFAULT '[]'::jsonb;

-- ── NPC identity: the player decides, nothing merges itself ─
ALTER TABLE npcs ADD COLUMN IF NOT EXISTS merged_into UUID REFERENCES npcs(id) ON DELETE SET NULL;
ALTER TABLE npcs ADD COLUMN IF NOT EXISTS distinct_from UUID[] NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS npc_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  session_id UUID REFERENCES sessions(id) ON DELETE SET NULL,
  npc_name TEXT NOT NULL,
  candidate_ids UUID[] NOT NULL DEFAULT '{}',
  met JSONB,
  interaction JSONB,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_npc_reviews_open ON npc_reviews(campaign_id, status);

ALTER TABLE npc_reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own npc reviews" ON npc_reviews;
CREATE POLICY "Users manage own npc reviews"
  ON npc_reviews FOR ALL
  USING (campaign_id IN (SELECT id FROM campaigns WHERE user_id = auth.uid()))
  WITH CHECK (campaign_id IN (SELECT id FROM campaigns WHERE user_id = auth.uid()));

-- ── Story threads: promises, debts, decisions, world changes ─
CREATE TABLE IF NOT EXISTS story_threads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  session_id UUID REFERENCES sessions(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN ('promise', 'debt', 'decision', 'world')),
  -- What the player knows
  summary TEXT NOT NULL,
  known_to_player BOOLEAN NOT NULL DEFAULT true,
  -- What only the DM knows
  trigger_hint TEXT,
  dm_secret TEXT,
  npc_ids UUID[] NOT NULL DEFAULT '{}',
  location_id UUID REFERENCES world_locations(id) ON DELETE SET NULL,
  -- In-story day, never a real-world date
  due_day INTEGER,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'surfaced', 'resolved')),
  outcome TEXT,
  resolved_session_id UUID REFERENCES sessions(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_story_threads_campaign ON story_threads(campaign_id, status);

-- RLS is on with no policies on purpose: rows hold DM secrets, so browsers get
-- no direct access. GET /api/story/:campaignId/threads returns the player's view.
ALTER TABLE story_threads ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS story_threads_updated_at ON story_threads;
CREATE TRIGGER story_threads_updated_at
  BEFORE UPDATE ON story_threads
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
