-- More than one game: which game a campaign belongs to, saved game state,
-- a library sorted by game, and a record of what the AI models use.
--
-- Additive. Every existing campaign becomes D&D 5.5e, the only game there was,
-- and keeps its id, story and characters. Column defaults fill the old rows, so
-- no update trigger runs and "last played" does not move. Safe to run again.
--
-- To undo, run supabase/rollbacks/019_game_systems_down.sql.

-- ── Campaigns ───────────────────────────────────────────────
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS system_id TEXT NOT NULL DEFAULT 'dnd';
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS ruleset_version TEXT NOT NULL DEFAULT '5.5e';
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS schema_version INTEGER NOT NULL DEFAULT 1;
-- Optional rules the player chose, and similar.
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS game_settings JSONB NOT NULL DEFAULT '{}'::jsonb;
-- The scene picture, kept until the player moves somewhere else.
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS scene_motif TEXT;

-- True for campaigns that exist today: they keep using rulebooks nobody has
-- sorted yet. New campaigns only use books marked with their own game.
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS uses_unsorted_library BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE campaigns ALTER COLUMN uses_unsorted_library SET DEFAULT false;

-- A campaign never changes game. There is no conversion between rules.
CREATE OR REPLACE FUNCTION keep_campaign_system()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.system_id IS DISTINCT FROM OLD.system_id THEN
    RAISE EXCEPTION 'A campaign cannot change game' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS campaigns_keep_system ON campaigns;
CREATE TRIGGER campaigns_keep_system
  BEFORE UPDATE ON campaigns
  FOR EACH ROW EXECUTE FUNCTION keep_campaign_system();

-- ── Saved state for games whose rules are calculated by the app ─
-- One row per campaign holds the character, the waiting roll and the recent
-- results, so a change is saved completely or not at all.
CREATE TABLE IF NOT EXISTS game_states (
  campaign_id UUID PRIMARY KEY REFERENCES campaigns(id) ON DELETE CASCADE,
  system_id TEXT NOT NULL,
  ruleset_version TEXT NOT NULL,
  schema_version INTEGER NOT NULL,
  -- Goes up by one with every change. A write with an old number is refused.
  version INTEGER NOT NULL DEFAULT 1,
  data JSONB NOT NULL,
  pending JSONB,
  log JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- No policies on purpose: rows hold difficulties and enemy values the player
-- must not see. GET /api/game/:campaignId returns the player's view.
ALTER TABLE game_states ENABLE ROW LEVEL SECURITY;
DROP TRIGGER IF EXISTS game_states_updated_at ON game_states;
CREATE TRIGGER game_states_updated_at
  BEFORE UPDATE ON game_states
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ── Turns ───────────────────────────────────────────────────
-- The browser gives each turn an id. The same id is never answered twice.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS turn_id UUID;
-- How a result was calculated, for the player to open.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS mechanics JSONB;
CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_turn ON messages(session_id, turn_id, role) WHERE turn_id IS NOT NULL;

-- A running summary of a long session, made from what the player has read.
-- The messages themselves are never removed.
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS scene_memory TEXT;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS scene_memory_until TIMESTAMPTZ;

-- ── Library ─────────────────────────────────────────────────
-- Null means the player has not said which game the book belongs to.
ALTER TABLE rulebooks ADD COLUMN IF NOT EXISTS system_id TEXT;
ALTER TABLE rulebooks ADD COLUMN IF NOT EXISTS ruleset_version TEXT;
ALTER TABLE rulebooks ADD COLUMN IF NOT EXISTS kind TEXT CHECK (kind IN ('rules', 'adventure', 'house_rules'));
ALTER TABLE rulebooks ADD COLUMN IF NOT EXISTS content_hash TEXT;

-- Searches only what this campaign may use. The campaign decides the game.
CREATE OR REPLACE FUNCTION match_library(
  query_embedding vector(1536),
  match_campaign_id UUID,
  match_user_id UUID,
  match_count INT DEFAULT 5
)
RETURNS TABLE (content TEXT, similarity FLOAT, metadata JSONB)
LANGUAGE sql STABLE
SET search_path = public, extensions
AS $$
  WITH campaign AS (
    SELECT c.id, c.system_id, c.ruleset_version, c.uses_unsorted_library
    FROM campaigns c
    WHERE c.id = match_campaign_id AND c.user_id = match_user_id
  )
  SELECT found.content, found.similarity, found.metadata
  FROM (
    SELECT d.content, 1 - (d.embedding <=> query_embedding) AS similarity, d.metadata
    FROM document_chunks d
    JOIN campaign ON d.campaign_id = campaign.id
    UNION ALL
    SELECT r.content, 1 - (r.embedding <=> query_embedding) AS similarity, r.metadata
    FROM rulebook_chunks r
    JOIN rulebooks b ON b.id = r.rulebook_id AND b.user_id = match_user_id
    CROSS JOIN campaign
    WHERE r.user_id = match_user_id
      AND ((b.system_id = campaign.system_id AND (b.ruleset_version IS NULL OR b.ruleset_version = campaign.ruleset_version))
        OR (b.system_id IS NULL AND campaign.uses_unsorted_library))
  ) found
  ORDER BY found.similarity DESC
  LIMIT match_count;
$$;
REVOKE ALL ON FUNCTION match_library(vector, UUID, UUID, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION match_library(vector, UUID, UUID, INT) TO service_role;

-- ── AI use ──────────────────────────────────────────────────
-- Numbers only. Never prompts, replies or keys.
CREATE TABLE IF NOT EXISTS ai_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE SET NULL,
  session_id UUID REFERENCES sessions(id) ON DELETE SET NULL,
  turn_id UUID,
  system_id TEXT,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  task TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ok', 'error', 'stopped')),
  attempt INTEGER NOT NULL DEFAULT 1,
  -- All input, cached or not. Null means the provider did not say.
  input_tokens INTEGER,
  cached_tokens INTEGER,
  cache_write_tokens INTEGER,
  -- All output, including reasoning.
  output_tokens INTEGER,
  reasoning_tokens INTEGER,
  latency_ms INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ai_usage_user ON ai_usage(user_id, created_at DESC);
ALTER TABLE ai_usage ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users read own AI use" ON ai_usage;
CREATE POLICY "Users read own AI use" ON ai_usage FOR SELECT USING (user_id = auth.uid());

CREATE TABLE IF NOT EXISTS ai_settings (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  level TEXT NOT NULL DEFAULT 'balanced' CHECK (level IN ('sparse', 'balanced', 'detailed')),
  -- { "model id": "level" }
  per_model JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE ai_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own AI settings" ON ai_settings;
CREATE POLICY "Users manage own AI settings" ON ai_settings FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

NOTIFY pgrst, 'reload schema';
