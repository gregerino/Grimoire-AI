-- Companions: who travels with the player, their numbers and what they have
-- done. Also portraits as jobs, so a picture is made once, shown before it is
-- used, and never lands on the wrong person.
--
-- Additive. No existing row is changed: no person becomes a companion, no
-- picture is made, moved or removed. Safe to run again.
--
-- To undo, run supabase/rollbacks/022_companions_down.sql.

-- ── The group ───────────────────────────────────────────────
-- One row per campaign, like game_states. Holds membership, agreements, each
-- companion's own profile and what only the server may know.
CREATE TABLE IF NOT EXISTS party_states (
  campaign_id UUID PRIMARY KEY REFERENCES campaigns(id) ON DELETE CASCADE,
  system_id TEXT NOT NULL,
  ruleset_version TEXT NOT NULL,
  -- Which rules the companions follow: 'dnd-2024' or 'last-standing-d10'.
  rules TEXT NOT NULL,
  profile_version INTEGER NOT NULL DEFAULT 1,
  -- Goes up by one with every change. A write with an old number is refused.
  version INTEGER NOT NULL DEFAULT 1,
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- No policies on purpose: `data` can hold a bite nobody has noticed.
-- GET /api/party/:campaignId returns the player's view.
ALTER TABLE party_states ENABLE ROW LEVEL SECURITY;
DROP TRIGGER IF EXISTS party_states_updated_at ON party_states;
CREATE TRIGGER party_states_updated_at
  BEFORE UPDATE ON party_states
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ── What has happened ───────────────────────────────────────
-- The id is made from the turn and the person, so the same turn can never
-- roll, spend or hurt twice.
CREATE TABLE IF NOT EXISTS party_events (
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  turn_id UUID,
  session_id UUID REFERENCES sessions(id) ON DELETE SET NULL,
  -- Kept when the person is merged with someone else or removed.
  actor_id UUID,
  target_id UUID,
  kind TEXT NOT NULL,
  rules TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  world_day INTEGER NOT NULL,
  world_hour INTEGER NOT NULL,
  location_id UUID REFERENCES world_locations(id) ON DELETE SET NULL,
  -- What the player may read.
  public JSONB NOT NULL,
  -- What only the server may read.
  secret JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (campaign_id, id)
);
CREATE INDEX IF NOT EXISTS idx_party_events_latest ON party_events(campaign_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_party_events_turn ON party_events(campaign_id, turn_id) WHERE turn_id IS NOT NULL;
ALTER TABLE party_events ENABLE ROW LEVEL SECURITY;

-- ── Saving everything together ──────────────────────────────
-- A companion's treatment changes both the companion's bag and the player's
-- health. Either all of it is saved or nothing is.
CREATE OR REPLACE FUNCTION save_party_turn(
  p_campaign_id UUID,
  p_party JSONB,             -- system_id, ruleset_version, rules, profile_version, version (0 = new), data
  p_events JSONB DEFAULT '[]'::jsonb,
  p_game JSONB DEFAULT NULL, -- version, data, pending, log
  p_player_hp INTEGER DEFAULT NULL,
  p_items JSONB DEFAULT '[]'::jsonb -- things that change owner: {id, delta} or {name, delta}
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  old_version INTEGER := (p_party->>'version')::int;
  item RECORD;
BEGIN
  IF old_version = 0 THEN
    INSERT INTO party_states (campaign_id, system_id, ruleset_version, rules, profile_version, version, data)
    VALUES (p_campaign_id, p_party->>'system_id', p_party->>'ruleset_version', p_party->>'rules', (p_party->>'profile_version')::int, 1, p_party->'data')
    ON CONFLICT (campaign_id) DO NOTHING;
  ELSE
    UPDATE party_states SET data = p_party->'data', version = old_version + 1
    WHERE campaign_id = p_campaign_id AND version = old_version;
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'stale party' USING ERRCODE = 'PT409'; END IF;

  IF p_game IS NOT NULL THEN
    UPDATE game_states SET data = p_game->'data', pending = NULLIF(p_game->'pending', 'null'::jsonb), log = p_game->'log', version = version + 1
    WHERE campaign_id = p_campaign_id AND version = (p_game->>'version')::int;
    IF NOT FOUND THEN RAISE EXCEPTION 'stale game' USING ERRCODE = 'PT409'; END IF;
  END IF;

  IF p_player_hp IS NOT NULL THEN
    UPDATE campaigns SET current_hp = p_player_hp WHERE id = p_campaign_id;
    UPDATE character_sheets SET data = jsonb_set(data, '{hp,current}', to_jsonb(p_player_hp))
    WHERE campaign_id = p_campaign_id AND data->'hp' ? 'current';
  END IF;

  FOR item IN SELECT * FROM jsonb_to_recordset(p_items) AS i(id UUID, name TEXT, delta INTEGER) LOOP
    IF item.id IS NULL THEN
      INSERT INTO inventory_items (campaign_id, name, quantity, category) VALUES (p_campaign_id, item.name, item.delta, 'other');
    ELSE
      UPDATE inventory_items SET quantity = quantity + item.delta WHERE id = item.id AND campaign_id = p_campaign_id AND quantity + item.delta >= 0;
      IF NOT FOUND THEN RAISE EXCEPTION 'stale item' USING ERRCODE = 'PT409'; END IF;
      DELETE FROM inventory_items WHERE id = item.id AND quantity = 0;
    END IF;
  END LOOP;

  -- An event that is already there stops everything: that turn is decided.
  INSERT INTO party_events (campaign_id, id, turn_id, session_id, actor_id, target_id, kind, rules, profile_version, world_day, world_hour, location_id, public, secret)
  SELECT p_campaign_id, e.id, e.turn_id, e.session_id, e.actor_id, e.target_id, e.kind, p_party->>'rules', (p_party->>'profile_version')::int, e.world_day, e.world_hour, e.location_id, e.public, e.secret
  FROM jsonb_to_recordset(p_events) AS e(id TEXT, turn_id UUID, session_id UUID, actor_id UUID, target_id UUID, kind TEXT, world_day INTEGER, world_hour INTEGER, location_id UUID, public JSONB, secret JSONB);

  RETURN old_version + 1;
END;
$$;
REVOKE ALL ON FUNCTION save_party_turn(UUID, JSONB, JSONB, JSONB, INTEGER, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION save_party_turn(UUID, JSONB, JSONB, JSONB, INTEGER, JSONB) TO service_role;

-- ── What people look like ───────────────────────────────────
-- Only what the game master has let the player see, one row per version.
CREATE TABLE IF NOT EXISTS npc_appearances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  npc_id UUID NOT NULL REFERENCES npcs(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  description TEXT NOT NULL,
  -- 'scene' from a reply, 'passage' chosen by the player, 'card' what the card already said.
  source TEXT NOT NULL CHECK (source IN ('scene', 'passage', 'card')),
  message_id UUID REFERENCES messages(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (npc_id, version)
);
ALTER TABLE npc_appearances ENABLE ROW LEVEL SECURITY;

-- ── Portraits being made ────────────────────────────────────
CREATE TABLE IF NOT EXISTS npc_image_jobs (
  id UUID PRIMARY KEY,
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  npc_id UUID NOT NULL REFERENCES npcs(id) ON DELETE CASCADE,
  -- ready: waits for the player's yes. stale: the picture changed meanwhile.
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'ready', 'accepted', 'rejected', 'failed', 'stale')),
  -- The picture the person had when the job began.
  expected_url TEXT,
  appearance_id UUID REFERENCES npc_appearances(id) ON DELETE SET NULL,
  url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Two presses, from two places, make one picture.
CREATE UNIQUE INDEX IF NOT EXISTS idx_npc_image_jobs_one ON npc_image_jobs(npc_id) WHERE status = 'running';
CREATE INDEX IF NOT EXISTS idx_npc_image_jobs_npc ON npc_image_jobs(npc_id, created_at DESC);
ALTER TABLE npc_image_jobs ENABLE ROW LEVEL SECURITY;
DROP TRIGGER IF EXISTS npc_image_jobs_updated_at ON npc_image_jobs;
CREATE TRIGGER npc_image_jobs_updated_at
  BEFORE UPDATE ON npc_image_jobs
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

NOTIFY pgrst, 'reload schema';
