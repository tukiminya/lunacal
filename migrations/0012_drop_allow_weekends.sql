-- Remove per-event-type allow_weekends restriction so availability is constrained solely by availability schedules, date overrides, and calendars.

ALTER TABLE event_types DROP COLUMN allow_weekends;
