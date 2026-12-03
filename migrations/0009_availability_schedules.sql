-- Support multiple named weekly availability schedules assignable per event type

CREATE TABLE IF NOT EXISTS availability_schedules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT OR IGNORE INTO availability_schedules (id, name, is_default)
VALUES ('sched_default', '基本スケジュール', 1);

CREATE TABLE availability_rules_new (
  id TEXT PRIMARY KEY,
  schedule_id TEXT NOT NULL DEFAULT 'sched_default' REFERENCES availability_schedules(id) ON DELETE CASCADE,
  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL
);

INSERT INTO availability_rules_new (id, schedule_id, day_of_week, start_time, end_time)
SELECT id, 'sched_default', day_of_week, start_time, end_time
FROM availability_rules;

DROP TABLE availability_rules;
ALTER TABLE availability_rules_new RENAME TO availability_rules;

CREATE INDEX IF NOT EXISTS idx_availability_rules_day ON availability_rules(day_of_week);
CREATE INDEX IF NOT EXISTS idx_availability_rules_schedule_day ON availability_rules(schedule_id, day_of_week);

ALTER TABLE event_types
  ADD COLUMN availability_schedule_id TEXT NOT NULL DEFAULT 'sched_default';
