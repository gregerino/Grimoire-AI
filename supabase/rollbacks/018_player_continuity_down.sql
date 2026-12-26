-- Undoes 018_player_continuity.sql.
--
-- This removes recaps, story threads, saved suggestions and duplicate reviews.
-- Campaigns, sessions, messages, diary entries, people and their interaction
-- logs are untouched. Export story_threads first if you may want it back.
--
-- People hidden by a merge become visible as separate entries again.

DROP TABLE IF EXISTS story_threads;
DROP TABLE IF EXISTS npc_reviews;
ALTER TABLE npcs DROP COLUMN IF EXISTS distinct_from;
ALTER TABLE npcs DROP COLUMN IF EXISTS merged_into;
ALTER TABLE messages DROP COLUMN IF EXISTS suggested_actions;
ALTER TABLE sessions DROP COLUMN IF EXISTS open_question;
ALTER TABLE sessions DROP COLUMN IF EXISTS recap;
