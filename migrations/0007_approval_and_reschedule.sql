-- Add requires_approval flag on event_types and expand bookings status for approval & reschedule workflows

ALTER TABLE event_types
  ADD COLUMN requires_approval INTEGER NOT NULL DEFAULT 0 CHECK (requires_approval IN (0, 1));

CREATE TABLE bookings_new (
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  event_type_id TEXT NOT NULL REFERENCES event_types(id) ON DELETE RESTRICT,
  event_title TEXT NOT NULL,
  event_duration_minutes INTEGER NOT NULL,
  event_location_type TEXT NOT NULL DEFAULT 'plain_text' CHECK (event_location_type IN ('google_meet', 'url', 'plain_text')),
  event_location TEXT NOT NULL DEFAULT '',
  attendee_name TEXT NOT NULL,
  attendee_email TEXT NOT NULL,
  attendee_timezone TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  start_at TEXT NOT NULL,
  end_at TEXT NOT NULL,
  blocked_start_at TEXT NOT NULL,
  blocked_end_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('pending', 'confirmed', 'reschedule_requested', 'cancelled')),
  cancel_reason TEXT,
  cancelled_by TEXT CHECK (cancelled_by IN ('attendee', 'host') OR cancelled_by IS NULL),
  reschedule_reason TEXT,
  approved_at TEXT,
  google_account_id TEXT,
  google_calendar_id TEXT,
  google_event_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT INTO bookings_new (
  id, uid, event_type_id,
  event_title, event_duration_minutes, event_location_type, event_location,
  attendee_name, attendee_email, attendee_timezone, notes,
  start_at, end_at, blocked_start_at, blocked_end_at,
  status, cancel_reason, cancelled_by,
  reschedule_reason, approved_at,
  google_account_id, google_calendar_id, google_event_id,
  created_at, updated_at
)
SELECT
  id, uid, event_type_id,
  event_title, event_duration_minutes, event_location_type, event_location,
  attendee_name, attendee_email, attendee_timezone, notes,
  start_at, end_at, blocked_start_at, blocked_end_at,
  status, cancel_reason, cancelled_by,
  NULL, CASE WHEN status = 'confirmed' THEN created_at ELSE NULL END,
  google_account_id, google_calendar_id, google_event_id,
  created_at, updated_at
FROM bookings;

DROP TABLE bookings;
ALTER TABLE bookings_new RENAME TO bookings;

CREATE INDEX IF NOT EXISTS idx_bookings_uid ON bookings(uid);
CREATE INDEX IF NOT EXISTS idx_bookings_status_window ON bookings(status, blocked_start_at, blocked_end_at);
CREATE INDEX IF NOT EXISTS idx_bookings_start_at ON bookings(start_at);
