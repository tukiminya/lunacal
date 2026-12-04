-- Replace R2 avatar object key with base64 data URL stored directly in D1.
-- Dropping avatar_key clears any previously registered R2-backed avatar image.

ALTER TABLE host_settings DROP COLUMN avatar_key;
ALTER TABLE host_settings ADD COLUMN avatar_data_url TEXT NOT NULL DEFAULT '';
