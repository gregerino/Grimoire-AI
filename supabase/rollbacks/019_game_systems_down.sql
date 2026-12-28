-- Undoes 019_game_systems.sql.
--
-- D&D campaigns are untouched. Campaigns in other games would be read as D&D
-- by the older app, so this stops if any exist. Export and delete them first.
-- Also removed: AI use records, AI settings, scene summaries, roll
-- explanations and which game each book was sorted under.

BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'campaigns' AND column_name = 'system_id')
     AND EXISTS (SELECT 1 FROM campaigns WHERE system_id <> 'dnd') THEN
    RAISE EXCEPTION 'There are campaigns in other games than D&D. Export and delete them before rolling back.';
  END IF;
END $$;

DROP FUNCTION IF EXISTS match_library(vector, UUID, UUID, INT);
DROP TABLE IF EXISTS ai_settings;
DROP TABLE IF EXISTS ai_usage;
DROP TABLE IF EXISTS game_states;
DROP INDEX IF EXISTS idx_messages_turn;
ALTER TABLE messages DROP COLUMN IF EXISTS mechanics, DROP COLUMN IF EXISTS turn_id;
ALTER TABLE sessions DROP COLUMN IF EXISTS scene_memory_until, DROP COLUMN IF EXISTS scene_memory;
ALTER TABLE rulebooks DROP COLUMN IF EXISTS content_hash, DROP COLUMN IF EXISTS kind, DROP COLUMN IF EXISTS ruleset_version, DROP COLUMN IF EXISTS system_id;
DROP TRIGGER IF EXISTS campaigns_keep_system ON campaigns;
DROP FUNCTION IF EXISTS keep_campaign_system();
ALTER TABLE campaigns
  DROP COLUMN IF EXISTS uses_unsorted_library, DROP COLUMN IF EXISTS scene_motif, DROP COLUMN IF EXISTS game_settings,
  DROP COLUMN IF EXISTS schema_version, DROP COLUMN IF EXISTS ruleset_version, DROP COLUMN IF EXISTS system_id;

COMMIT;

NOTIFY pgrst, 'reload schema';
