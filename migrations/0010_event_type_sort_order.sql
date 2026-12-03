ALTER TABLE event_types ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;

UPDATE event_types
SET sort_order = (
  SELECT COUNT(*)
  FROM event_types AS earlier
  WHERE earlier.created_at < event_types.created_at
     OR (earlier.created_at = event_types.created_at AND earlier.id < event_types.id)
);

ALTER TABLE event_types DROP COLUMN color;
