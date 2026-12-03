-- Add structured meeting location_type to event_types and bookings

ALTER TABLE event_types
  ADD COLUMN location_type TEXT NOT NULL DEFAULT 'plain_text'
  CHECK (location_type IN ('google_meet', 'url', 'plain_text'));

ALTER TABLE bookings
  ADD COLUMN event_location_type TEXT NOT NULL DEFAULT 'plain_text'
  CHECK (event_location_type IN ('google_meet', 'url', 'plain_text'));
