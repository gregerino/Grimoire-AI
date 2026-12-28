-- Undoes 020_player_journal.sql without losing what the player has written.
--
-- journal_entries is left in place: earlier versions of the app never read it,
-- and running 020 again picks the notes up where they were. Removed are the
-- change lists, the followed quest and the read marker.
--
-- To remove the notes as well, export them first and then run by hand:
--   COPY journal_entries TO STDOUT WITH CSV HEADER;
--   DROP TABLE journal_entries;

DROP TABLE IF EXISTS journal_state;
ALTER TABLE messages DROP COLUMN IF EXISTS changes;
NOTIFY pgrst, 'reload schema';
