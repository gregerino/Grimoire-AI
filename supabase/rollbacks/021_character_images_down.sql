-- Undoes 021_character_images.sql. This deletes every uploaded character picture.
DROP TABLE IF EXISTS character_images;
NOTIFY pgrst, 'reload schema';
