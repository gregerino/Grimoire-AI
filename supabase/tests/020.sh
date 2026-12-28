#!/bin/bash
# Runs every migration, 020 twice, and the rollback in a throwaway local
# Postgres container. Never connects to Supabase. Needs Docker.
set -euo pipefail
cd "$(dirname "$0")/.."
name=grimoire-journal-test
docker rm -f "$name" >/dev/null 2>&1 || true
# The image the Supabase CLI uses, so extensions and roles are the real ones.
image=${POSTGRES_IMAGE:-public.ecr.aws/supabase/postgres:17.6.1.165}
docker run -d --name "$name" -e POSTGRES_PASSWORD=local "$image" >/dev/null
trap 'docker rm -f "$name" >/dev/null' EXIT
admin() { docker exec -e PGPASSWORD=local -i "$name" psql -v ON_ERROR_STOP=1 -qAt -h 127.0.0.1 -U supabase_admin "$@"; }
sql() { admin -d grimoire_test "$@"; }
for _ in $(seq 120); do admin -d postgres -c 'select 1' >/dev/null 2>&1 && break; sleep 0.5; done
# An empty database of its own. The image's own one has a partial Supabase schema.
admin -d postgres -c 'CREATE DATABASE grimoire_test TEMPLATE template0'

# The parts of Supabase the migrations expect.
sql <<'SQL'
CREATE SCHEMA auth; CREATE SCHEMA storage; CREATE SCHEMA extensions;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
CREATE TABLE storage.objects (id uuid, bucket_id text, name text, owner uuid);
CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql AS $$ SELECT string_to_array(name, '/') $$;
CREATE PUBLICATION supabase_realtime;
GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
SQL
for f in migrations/0*.sql; do [[ $f == *020_* ]] || sql -f - < "$f" >/dev/null 2>/tmp/020-error || { echo "$f"; cat /tmp/020-error; exit 1; }; done

# An old campaign with texts in every place the player could write before.
sql <<'SQL'
INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');
INSERT INTO campaigns (id, user_id, name, player_notes, dm_notes) VALUES ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'Old', '<p>free page</p>', 'dm');
INSERT INTO sessions (id, campaign_id) VALUES ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1');
INSERT INTO messages (id, session_id, campaign_id, role, content) VALUES ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 'assistant', 'Hello');
INSERT INTO world_locations (campaign_id, name, type, notes) VALUES ('00000000-0000-0000-0000-0000000000a1', 'Mill', 'building', '["place note"]');
INSERT INTO game_states (campaign_id, system_id, ruleset_version, schema_version, data) VALUES ('00000000-0000-0000-0000-0000000000a1', 'last-standing', 'core-1', 1, '{"journal":{"notes":"a","objectives":"b","kills":"c"}}');
SQL
fingerprint() { sql -c "SELECT md5(concat((SELECT string_agg(concat(id, player_notes, dm_notes, updated_at), '') FROM campaigns), (SELECT string_agg(notes::text, '') FROM world_locations), (SELECT string_agg(data::text, '') FROM game_states), (SELECT string_agg(content, '') FROM messages)))"; }
before=$(fingerprint)
sql -f - < migrations/020_player_journal.sql
sql -f - < migrations/020_player_journal.sql 2>/dev/null
[ "$before" = "$(fingerprint)" ] || { echo 'Old texts changed'; exit 1; }
[ "$(sql -c 'SELECT count(*) FROM journal_entries')" = 0 ] || { echo 'Old texts became notes by themselves'; exit 1; }
sql <<'SQL'
INSERT INTO journal_entries (id, campaign_id, user_id, quote, source_kind, message_id) VALUES
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'Hello', 'message', '00000000-0000-0000-0000-0000000000d1');
INSERT INTO journal_state (campaign_id, user_id, followed_recipe) VALUES ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'shiv');
DO $$ BEGIN
  ASSERT (SELECT visibility FROM journal_entries) = 'private', 'private from the start';
  DELETE FROM messages;
  ASSERT (SELECT message_id IS NULL AND source_kind = 'message' AND quote = 'Hello' FROM journal_entries), 'the note survives its source';
END $$;
SET ROLE authenticated; SET test.uid = '00000000-0000-0000-0000-000000000001';
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM journal_entries) = 0, 'only the server reads notes';
  ASSERT (SELECT count(*) FROM journal_state) = 0, 'only the server reads the state';
END $$;
SQL
sql -f - < rollbacks/020_player_journal_down.sql
[ "$(sql -c 'SELECT count(*) FROM journal_entries')" = 1 ] || { echo 'Rollback lost a note'; exit 1; }
sql -f - < migrations/020_player_journal.sql 2>/dev/null
[ "$(sql -c 'SELECT quote FROM journal_entries')" = Hello ] || { echo 'The note did not come back'; exit 1; }
echo 'Migration 020: up, again, old texts, access, rollback and up once more all work.'
