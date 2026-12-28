-- The player's journal: notes with sources, what the player follows, and what
-- changed after each reply.
--
-- Additive only. No existing row or column is changed: campaigns.player_notes,
-- world_locations.notes, npcs.notes and saved game states stay as they are, and
-- nothing in them becomes shared. The app keeps working if this has not been
-- run yet (the new notes are then switched off). Safe to run again.
--
-- To undo, run supabase/rollbacks/020_player_journal_down.sql. It keeps the notes.

CREATE TABLE IF NOT EXISTS journal_entries (
  -- Chosen by the browser, so that saving twice makes one note.
  id UUID PRIMARY KEY,
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'note' CHECK (kind IN ('note', 'clue', 'theory', 'plan', 'quote')),
  certainty TEXT CHECK (certainty IN ('confirmed', 'rumor', 'theory', 'conflicting')),
  -- Words from the story, apart from the player's own.
  quote TEXT,
  comment TEXT NOT NULL DEFAULT '',
  speaker_npc_id UUID REFERENCES npcs(id) ON DELETE SET NULL,
  -- source_kind stays when the source is deleted: the note can still say so.
  source_kind TEXT CHECK (source_kind IN ('message', 'chapter')),
  session_id UUID REFERENCES sessions(id) ON DELETE SET NULL,
  message_id UUID REFERENCES messages(id) ON DELETE SET NULL,
  quote_start INTEGER,
  location_id UUID REFERENCES world_locations(id) ON DELETE SET NULL,
  world_day INTEGER,
  world_hour INTEGER,
  npc_ids UUID[] NOT NULL DEFAULT '{}',
  location_ids UUID[] NOT NULL DEFAULT '{}',
  quest_ids UUID[] NOT NULL DEFAULT '{}',
  conflict_ids UUID[] NOT NULL DEFAULT '{}',
  pinned BOOLEAN NOT NULL DEFAULT false,
  -- Only 'shared' may ever be read by a model. The player chooses it per note.
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'shared')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_journal_entries_campaign ON journal_entries(campaign_id, user_id, created_at DESC);

-- RLS is on with no policies on purpose: every read and write goes through
-- /api/journal, which checks the campaign and all links.
ALTER TABLE journal_entries ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS journal_state (
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  followed_kind TEXT CHECK (followed_kind IN ('quest', 'goal')),
  followed_id UUID REFERENCES quests(id) ON DELETE SET NULL,
  followed_recipe TEXT,
  -- Changes after this moment have not been seen.
  seen_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (campaign_id, user_id)
);
ALTER TABLE journal_state ENABLE ROW LEVEL SECURITY;

-- What the turn changed in the saved state, stored with the reply it belongs to.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS changes JSONB;

NOTIFY pgrst, 'reload schema';
