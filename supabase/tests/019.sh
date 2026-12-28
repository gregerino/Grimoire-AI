#!/bin/bash
# Runs every migration, 019 twice, and the rollback in a throwaway local
# Postgres container. Never connects to Supabase. Needs Docker.
set -euo pipefail
cd "$(dirname "$0")/.."
name=grimoire-migration-test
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
for f in migrations/0{01,02,03,04,05,06,07,08,09,10,11,12,13,14,15,16,17,18}_*.sql; do sql -f - < "$f" >/dev/null 2>/tmp/019-error || { echo "$f"; cat /tmp/019-error; exit 1; }; done

sql <<'SQL'
INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');
INSERT INTO campaigns (id, user_id, name, updated_at) VALUES ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'Old', '2020-01-01');
INSERT INTO rulebooks (id, user_id, filename, storage_path) VALUES ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000001', 'unsorted.pdf', 'x');
INSERT INTO rulebook_chunks (rulebook_id, user_id, content, embedding) SELECT id, user_id, 'unsorted', array_fill(1, ARRAY[1536])::vector FROM rulebooks;
SQL
before=$(sql -c "SELECT md5(string_agg(c::text, '')) FROM (SELECT id, name, updated_at, character_level FROM campaigns) c")
sql -f - < migrations/019_game_systems.sql
sql -f - < migrations/019_game_systems.sql 2>/dev/null
sql <<'SQL'
DO $$
DECLARE q vector := array_fill(1, ARRAY[1536])::vector; u uuid := '00000000-0000-0000-0000-000000000001'; n int; t text;
BEGIN
  ASSERT (SELECT system_id = 'dnd' AND ruleset_version = '5.5e' AND uses_unsorted_library FROM campaigns), 'old campaign is D&D';
  INSERT INTO campaigns (id, user_id, name, system_id, ruleset_version) VALUES ('00000000-0000-0000-0000-0000000000a2', u, 'LS', 'last-standing', 'core-1');
  INSERT INTO rulebooks (id, user_id, filename, storage_path, system_id, ruleset_version, kind) VALUES ('00000000-0000-0000-0000-0000000000b2', u, 'ls.pdf', 'y', 'last-standing', 'core-1', 'rules');
  INSERT INTO rulebook_chunks (rulebook_id, user_id, content, embedding) VALUES ('00000000-0000-0000-0000-0000000000b2', u, 'ls', q);
  SELECT string_agg(content, ',') INTO t FROM match_library(q, '00000000-0000-0000-0000-0000000000a1', u, 9);
  ASSERT t = 'unsorted', 'old campaign keeps its books, got ' || t;
  SELECT string_agg(content, ',') INTO t FROM match_library(q, '00000000-0000-0000-0000-0000000000a2', u, 9);
  ASSERT t = 'ls', 'new campaign sees its own game, got ' || t;
  SELECT count(*) INTO n FROM match_library(q, '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000002', 9);
  ASSERT n = 0, 'another user sees nothing';
  BEGIN
    UPDATE campaigns SET system_id = 'dnd' WHERE name = 'LS';
    RAISE EXCEPTION 'game changed';
  EXCEPTION WHEN check_violation THEN NULL; END;
  INSERT INTO game_states (campaign_id, system_id, ruleset_version, schema_version, data) VALUES ('00000000-0000-0000-0000-0000000000a2', 'last-standing', 'core-1', 1, '{}');
END $$;
SET ROLE authenticated; SET test.uid = '00000000-0000-0000-0000-000000000001';
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM campaigns) = 2, 'player reads own campaigns';
  ASSERT (SELECT count(*) FROM game_states) = 0, 'player cannot read hidden state';
END $$;
SQL
if sql -f - < rollbacks/019_game_systems_down.sql 2>/dev/null; then echo 'Rollback ignored a Last Standing campaign'; exit 1; fi
sql -c "DELETE FROM campaigns WHERE system_id <> 'dnd'"
sql -f - < rollbacks/019_game_systems_down.sql
after=$(sql -c "SELECT md5(string_agg(c::text, '')) FROM (SELECT id, name, updated_at, character_level FROM campaigns) c")
[ "$before" = "$after" ] || { echo 'Old campaigns changed'; exit 1; }
sql -f - < migrations/019_game_systems.sql
echo 'Migration 019: up, again, search, access, rollback and up once more all work.'
