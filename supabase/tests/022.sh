#!/bin/bash
# Runs every migration, 022 twice, and the rollback in a throwaway local
# Postgres container. Never connects to Supabase. Needs Docker.
set -euo pipefail
cd "$(dirname "$0")/.."
name=grimoire-party-test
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
for f in migrations/0*.sql; do [[ $f == *022_* ]] || sql -f - < "$f" >/dev/null 2>/tmp/022-error || { echo "$f"; cat /tmp/022-error; exit 1; }; done

C=00000000-0000-0000-0000-0000000000a1; N=00000000-0000-0000-0000-0000000000b1
sql <<SQL
INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000001');
INSERT INTO campaigns (id, user_id, name, current_hp) VALUES ('$C', '00000000-0000-0000-0000-000000000001', 'Old', 9);
INSERT INTO npcs (id, campaign_id, name, portrait_url) VALUES ('$N', '$C', 'Known', 'http://old/picture.png');
INSERT INTO character_sheets (campaign_id, data) VALUES ('$C', '{"hp":{"current":9,"max":28}}');
INSERT INTO inventory_items (id, campaign_id, name, quantity, category) VALUES ('00000000-0000-0000-0000-0000000000f1', '$C', 'Rope', 2, 'gear');
INSERT INTO game_states (campaign_id, system_id, ruleset_version, schema_version, data) VALUES ('$C', 'last-standing', 'core-1', 1, '{"health":12}');
SQL
fingerprint() { sql -c "SELECT md5(concat((SELECT string_agg(npcs::text, '') FROM npcs), (SELECT string_agg(campaigns::text, '') FROM campaigns), (SELECT string_agg(game_states::text, '') FROM game_states)))"; }
before=$(fingerprint)
sql -f - < migrations/022_companions.sql
sql -f - < migrations/022_companions.sql 2>/dev/null
[ "$before" = "$(fingerprint)" ] || { echo 'Old rows changed'; exit 1; }
[ "$(sql -c 'SELECT (SELECT count(*) FROM party_states) + (SELECT count(*) FROM npc_image_jobs)')" = 0 ] || { echo 'Someone joined by themselves'; exit 1; }

party() { echo "{\"system_id\":\"dnd\",\"ruleset_version\":\"5.5e\",\"rules\":\"dnd-2024\",\"profile_version\":1,\"version\":$1,\"data\":{\"n\":$1}}"; }
event() { echo "[{\"id\":\"$1\",\"actor_id\":\"$N\",\"kind\":\"heal\",\"world_day\":1,\"world_hour\":8,\"public\":{}}]"; }
refused() { if sql -c "$1" >/dev/null 2>&1; then echo "Should have been refused: $2"; exit 1; fi; }
[ "$(sql -c "SELECT save_party_turn('$C', '$(party 0)')")" = 1 ]
[ "$(sql -c "SELECT save_party_turn('$C', '$(party 1)', '$(event a)', '{\"version\":1,\"data\":{\"health\":25},\"pending\":null,\"log\":[]}', 19)")" = 2 ]
refused "SELECT save_party_turn('$C', '$(party 0)')" 'a second first row'
refused "SELECT save_party_turn('$C', '$(party 1)')" 'an old version'
refused "SELECT save_party_turn('$C', '$(party 2)', '[]', '{\"version\":1,\"data\":{},\"log\":[]}')" 'an old game version'
refused "SELECT save_party_turn('$C', '$(party 2)', '$(event a)')" 'the same event twice'
rope() { echo "[{\"id\":\"00000000-0000-0000-0000-0000000000f1\",\"delta\":$1}]"; }
refused "SELECT save_party_turn('$C', '$(party 2)', '[]', NULL, NULL, '$(rope -3)')" 'giving more than there is'
sql <<SQL
DO \$\$ BEGIN
  ASSERT (SELECT version = 2 AND data = '{"n":1}' FROM party_states), 'a refused save leaves nothing behind';
  ASSERT (SELECT version = 2 AND data = '{"health":25}' AND pending IS NULL FROM game_states), 'the game is saved with the group';
  ASSERT (SELECT current_hp FROM campaigns) = 19, 'the player is healed';
  ASSERT (SELECT data->'hp'->>'current' FROM character_sheets) = '19', 'on the sheet too';
END \$\$;
INSERT INTO npc_image_jobs (id, campaign_id, npc_id) VALUES (gen_random_uuid(), '$C', '$N');
SQL
refused "INSERT INTO npc_image_jobs (id, campaign_id, npc_id) VALUES (gen_random_uuid(), '$C', '$N')" 'two pictures at once'
sql <<'SQL'
SET ROLE authenticated; SET test.uid = '00000000-0000-0000-0000-000000000001';
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM party_states) + (SELECT count(*) FROM party_events) + (SELECT count(*) FROM npc_image_jobs) = 0, 'only the server reads the group';
END $$;
SQL
[ "$(sql -c "SELECT save_party_turn('$C', '$(party 2)', '[]', NULL, NULL, '$(rope -2)')")" = 3 ]
[ "$(sql -c 'SELECT count(*) FROM inventory_items')" = 0 ] || { echo 'An empty item stays'; exit 1; }
refused "SET ROLE authenticated; SELECT save_party_turn('$C', '$(party 2)')" 'a player calling the function'
people=$(sql -c "SELECT md5(string_agg(npcs::text, '')) FROM npcs")
sql -f - < rollbacks/022_companions_down.sql
[ "$people" = "$(sql -c "SELECT md5(string_agg(npcs::text, '')) FROM npcs")" ] || { echo 'The rollback touched people'; exit 1; }
sql -f - < migrations/022_companions.sql
echo '022 ok'
