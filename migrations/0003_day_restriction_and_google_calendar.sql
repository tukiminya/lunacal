-- Add per-event-type weekday/weekend setting and multi-account Google Calendar tables

ALTER TABLE event_types
  ADD COLUMN allow_weekends INTEGER NOT NULL DEFAULT 1 CHECK (allow_weekends IN (0, 1));

-- Update seeded defaults so both weekday-only and weekend-enabled examples exist
UPDATE event_types SET allow_weekends = 0 WHERE id IN ('evt_15min', 'evt_30min');
UPDATE event_types SET allow_weekends = 1 WHERE id = 'evt_60min';

-- Add default weekend working hours for fresh/seeded installs so weekend-enabled event types work immediately
INSERT OR IGNORE INTO availability_rules (id, day_of_week, start_time, end_time) VALUES
  ('avail_sat', 6, '10:00', '17:00'),
  ('avail_sun', 0, '10:00', '17:00');

-- Connected Google accounts (supports multiple accounts)
CREATE TABLE IF NOT EXISTS google_calendar_accounts (
  id TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  access_token TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  token_expires_at TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT '',
  is_write_target INTEGER NOT NULL DEFAULT 0 CHECK (is_write_target IN (0, 1)),
  write_calendar_id TEXT NOT NULL DEFAULT 'primary',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Individual calendars belonging to each connected Google account
CREATE TABLE IF NOT EXISTS google_calendars (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES google_calendar_accounts(id) ON DELETE CASCADE,
  calendar_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),
  access_role TEXT NOT NULL DEFAULT 'reader',
  background_color TEXT NOT NULL DEFAULT '#2563eb',
  check_conflicts INTEGER NOT NULL DEFAULT 1 CHECK (check_conflicts IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE(account_id, calendar_id)
);

CREATE INDEX IF NOT EXISTS idx_google_calendars_account ON google_calendars(account_id);
CREATE INDEX IF NOT EXISTS idx_google_calendars_conflicts ON google_calendars(check_conflicts);

-- Store created Google Calendar event reference on bookings for cancellation sync
ALTER TABLE bookings ADD COLUMN google_account_id TEXT;
ALTER TABLE bookings ADD COLUMN google_calendar_id TEXT;
ALTER TABLE bookings ADD COLUMN google_event_id TEXT;
