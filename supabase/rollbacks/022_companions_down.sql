-- Undoes 022_companions.sql. People, their memories and their pictures live in
-- npcs and are not touched. What disappears is who travelled with the player,
-- the companions' own numbers and the log of what they did.
--
-- To keep a copy, run these first:
--   COPY party_states TO STDOUT WITH CSV HEADER;
--   COPY party_events TO STDOUT WITH CSV HEADER;
--   COPY npc_appearances TO STDOUT WITH CSV HEADER;

DROP FUNCTION IF EXISTS save_party_turn(UUID, JSONB, JSONB, JSONB, INTEGER, JSONB);
DROP TABLE IF EXISTS npc_image_jobs;
DROP TABLE IF EXISTS npc_appearances;
DROP TABLE IF EXISTS party_events;
DROP TABLE IF EXISTS party_states;
NOTIFY pgrst, 'reload schema';
