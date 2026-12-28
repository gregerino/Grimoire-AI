-- The player's own picture of their character, in every game.
--
-- Additive only. The app keeps working if this has not been run yet (the
-- picture is then hidden). Safe to run again.
--
-- To undo, run supabase/rollbacks/021_character_images_down.sql.

-- A table and not a public bucket: the picture may be a photo of the player, so
-- only the owner can read it, and it goes away together with the campaign. The
-- browser shrinks it first, and that also removes the place it was taken.
CREATE TABLE IF NOT EXISTS character_images (
  campaign_id UUID PRIMARY KEY REFERENCES campaigns(id) ON DELETE CASCADE,
  image TEXT NOT NULL CHECK (length(image) <= 600000 AND image LIKE 'data:image/jpeg;base64,%'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE character_images ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage their own character images" ON character_images;
CREATE POLICY "Users manage their own character images" ON character_images FOR ALL
  USING (campaign_id IN (SELECT id FROM campaigns WHERE user_id = auth.uid()))
  WITH CHECK (campaign_id IN (SELECT id FROM campaigns WHERE user_id = auth.uid()));
GRANT SELECT, INSERT, UPDATE, DELETE ON character_images TO authenticated;

NOTIFY pgrst, 'reload schema';
