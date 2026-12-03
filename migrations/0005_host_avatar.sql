-- Add host avatar R2 object key to host_settings

ALTER TABLE host_settings
  ADD COLUMN avatar_key TEXT NOT NULL DEFAULT '';
