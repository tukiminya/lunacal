-- Add optional dynamic duration options JSON array on event_types

ALTER TABLE event_types
  ADD COLUMN duration_options TEXT NOT NULL DEFAULT '[]';
