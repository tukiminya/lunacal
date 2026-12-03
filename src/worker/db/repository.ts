import { D1Client } from "@effect/sql-d1"
import { Effect } from "effect"
import * as Reactivity from "effect/reactivity/Reactivity"
import type { SqlError } from "effect/sql/SqlError"
import type * as Statement from "effect/sql/Statement"
import { parseDurationOptionsJson } from "../../shared/duration.ts"
import { InternalError } from "../../shared/errors.ts"
import type {
  AvailabilityRule,
  AvailabilityRuleInput,
  AvailabilityScheduleItem,
  BookingDetail,
  BookingFilter,
  BookingStatus,
  DateOverride,
  EventType,
  GoogleCalendarAccount,
  GoogleCalendarItem,
  HostSettings,
  LocationType,
  UpdateEventTypePayload,
  UpdateGoogleAccountPayload,
  UpdateHostSettingsPayload,
  UpsertDateOverridePayload
} from "../../shared/schemas.ts"
import type { ExistingBookingInterval } from "../domain/slots.ts"
import { avatarKeyToPublicUrl } from "../avatar.ts"
import { WorkerEnv } from "../env.ts"

interface HostSettingsRow {
  readonly id: number
  readonly name: string
  readonly bio: string
  readonly timezone: string
  readonly avatar_key: string
  readonly updated_at: string
}

interface EventTypeRow {
  readonly id: string
  readonly slug: string
  readonly title: string
  readonly description: string
  readonly duration_minutes: number
  readonly duration_options?: string | null
  readonly slot_interval_minutes: number
  readonly buffer_before_minutes: number
  readonly buffer_after_minutes: number
  readonly min_notice_minutes: number
  readonly max_days_ahead: number
  readonly location_type: LocationType
  readonly location: string
  readonly color: string
  readonly allow_weekends: number
  readonly requires_approval: number
  readonly availability_schedule_id?: string | null
  readonly is_active: number
  readonly created_at: string
  readonly updated_at: string
}

interface AvailabilityScheduleRow {
  readonly id: string
  readonly name: string
  readonly is_default: number
  readonly created_at: string
  readonly updated_at: string
}

interface AvailabilityRuleRow {
  readonly id: string
  readonly schedule_id: string
  readonly day_of_week: number
  readonly start_time: string
  readonly end_time: string
}

interface DateOverrideRow {
  readonly id: string
  readonly date: string
  readonly is_unavailable: number
  readonly start_time: string | null
  readonly end_time: string | null
  readonly reason: string
}

interface BookingRow {
  readonly id: string
  readonly uid: string
  readonly event_type_id: string
  readonly event_type_slug?: string | null
  readonly event_requires_approval?: number | null
  readonly event_title: string
  readonly event_duration_minutes: number
  readonly event_location_type: LocationType
  readonly event_location: string
  readonly attendee_name: string
  readonly attendee_email: string
  readonly attendee_timezone: string
  readonly notes: string
  readonly start_at: string
  readonly end_at: string
  readonly blocked_start_at: string
  readonly blocked_end_at: string
  readonly status: BookingStatus
  readonly cancel_reason: string | null
  readonly cancelled_by: "attendee" | "host" | null
  readonly reschedule_reason: string | null
  readonly approved_at: string | null
  readonly google_account_id: string | null
  readonly google_calendar_id: string | null
  readonly google_event_id: string | null
  readonly created_at: string
  readonly updated_at: string
}

interface GoogleAccountRow {
  readonly id: string
  readonly google_sub: string
  readonly email: string
  readonly display_name: string
  readonly access_token: string
  readonly refresh_token: string
  readonly token_expires_at: string
  readonly scope: string
  readonly is_write_target: number
  readonly write_calendar_id: string
  readonly created_at: string
  readonly updated_at: string
}

interface GoogleCalendarRow {
  readonly id: string
  readonly account_id: string
  readonly calendar_id: string
  readonly summary: string
  readonly is_primary: number
  readonly access_role: string
  readonly background_color: string
  readonly check_conflicts: number
  readonly created_at: string
  readonly updated_at: string
}

export interface GoogleAccountRecord {
  readonly id: string
  readonly googleSub: string
  readonly email: string
  readonly displayName: string
  readonly accessToken: string
  readonly refreshToken: string
  readonly tokenExpiresAt: string
  readonly scope: string
  readonly isWriteTarget: boolean
  readonly writeCalendarId: string
  readonly createdAt: string
  readonly updatedAt: string
}

export interface BookingGoogleEventRef {
  readonly googleAccountId: string
  readonly googleCalendarId: string
  readonly googleEventId: string
}

function mapHostSettings(row: HostSettingsRow): HostSettings {
  return {
    name: row.name,
    bio: row.bio,
    timezone: row.timezone,
    avatarUrl: avatarKeyToPublicUrl(row.avatar_key ?? ""),
    updatedAt: row.updated_at
  }
}

function mapEventType(row: EventTypeRow): EventType {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    durationMinutes: row.duration_minutes,
    durationOptions: parseDurationOptionsJson(row.duration_options),
    slotIntervalMinutes: row.slot_interval_minutes,
    bufferBeforeMinutes: row.buffer_before_minutes,
    bufferAfterMinutes: row.buffer_after_minutes,
    minNoticeMinutes: row.min_notice_minutes,
    maxDaysAhead: row.max_days_ahead,
    locationType: row.location_type ?? "plain_text",
    location: row.location,
    color: row.color,
    allowWeekends: row.allow_weekends === 1,
    requiresApproval: (row.requires_approval ?? 0) === 1,
    availabilityScheduleId: row.availability_schedule_id || "sched_default",
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function mapAvailabilityRule(row: AvailabilityRuleRow): AvailabilityRule {
  return {
    id: row.id,
    dayOfWeek: row.day_of_week,
    startTime: row.start_time,
    endTime: row.end_time
  }
}

function mapDateOverride(row: DateOverrideRow): DateOverride {
  return {
    id: row.id,
    date: row.date,
    isUnavailable: row.is_unavailable === 1,
    startTime: row.start_time,
    endTime: row.end_time,
    reason: row.reason
  }
}

function mapBooking(row: BookingRow, host: HostSettings): BookingDetail {
  return {
    id: row.id,
    uid: row.uid,
    eventTypeId: row.event_type_id,
    eventTypeSlug: row.event_type_slug ?? "",
    eventRequiresApproval: (row.event_requires_approval ?? 0) === 1,
    eventTitle: row.event_title,
    eventDurationMinutes: row.event_duration_minutes,
    eventLocationType: row.event_location_type ?? "plain_text",
    eventLocation: row.event_location,
    hostName: host.name,
    hostTimezone: host.timezone,
    attendeeName: row.attendee_name,
    attendeeEmail: row.attendee_email,
    attendeeTimezone: row.attendee_timezone,
    notes: row.notes,
    startAt: row.start_at,
    endAt: row.end_at,
    status: row.status,
    cancelReason: row.cancel_reason,
    cancelledBy: row.cancelled_by,
    rescheduleReason: row.reschedule_reason ?? null,
    approvedAt: row.approved_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function mapGoogleCalendar(row: GoogleCalendarRow): GoogleCalendarItem {
  return {
    id: row.id,
    accountId: row.account_id,
    calendarId: row.calendar_id,
    summary: row.summary,
    isPrimary: row.is_primary === 1,
    accessRole: row.access_role,
    backgroundColor: row.background_color,
    checkConflicts: row.check_conflicts === 1
  }
}

function mapGoogleAccountRecord(row: GoogleAccountRow): GoogleAccountRecord {
  return {
    id: row.id,
    googleSub: row.google_sub,
    email: row.email,
    displayName: row.display_name,
    accessToken: row.access_token,
    refreshToken: row.refresh_token,
    tokenExpiresAt: row.token_expires_at,
    scope: row.scope,
    isWriteTarget: row.is_write_target === 1,
    writeCalendarId: row.write_calendar_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function mapGoogleAccountPublic(
  row: GoogleAccountRow,
  calendars: ReadonlyArray<GoogleCalendarItem>
): GoogleCalendarAccount {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    isWriteTarget: row.is_write_target === 1,
    writeCalendarId: row.write_calendar_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    calendars
  }
}

function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`
}

function withSql<A>(
  fn: (
    sql: D1Client.D1Client & import("effect/sql/SqlClient").SqlClient
  ) => Effect.Effect<A, SqlError>
): Effect.Effect<A, InternalError, WorkerEnv> {
  return Effect.gen(function* () {
    const workerEnv = yield* WorkerEnv
    const env = workerEnv.get()
    return yield* Effect.scoped(
      Effect.gen(function* () {
        const sql = yield* D1Client.make({ db: env.DB })
        return yield* fn(sql)
      })
    ).pipe(
      Effect.provide(Reactivity.layer),
      Effect.catchTag("SqlError", (err) =>
        Effect.fail(
          new InternalError({
            message: `Database error: ${err.message}`
          })
        )
      )
    )
  })
}

export const dbGetHostSettings = (): Effect.Effect<HostSettings, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const rows = yield* sql<HostSettingsRow>`
        SELECT id, name, bio, timezone, avatar_key, updated_at
        FROM host_settings
        WHERE id = 1
      `
      if (rows.length > 0) {
        return mapHostSettings(rows[0]!)
      }
      const nowIso = new Date().toISOString()
      yield* sql`
        INSERT OR IGNORE INTO host_settings (id, name, bio, timezone, avatar_key, updated_at)
        VALUES (1, 'Owner', '', 'Asia/Tokyo', '', ${nowIso})
      `
      const inserted = yield* sql<HostSettingsRow>`
        SELECT id, name, bio, timezone, avatar_key, updated_at
        FROM host_settings
        WHERE id = 1
      `
      return mapHostSettings(inserted[0]!)
    })
  )

export const dbUpdateHostSettings = (
  payload: UpdateHostSettingsPayload
): Effect.Effect<HostSettings, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const nowIso = new Date().toISOString()
      yield* sql`
        INSERT INTO host_settings (id, name, bio, timezone, avatar_key, updated_at)
        VALUES (1, ${payload.name}, ${payload.bio}, ${payload.timezone}, '', ${nowIso})
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          bio = excluded.bio,
          timezone = excluded.timezone,
          updated_at = excluded.updated_at
      `
      const rows = yield* sql<HostSettingsRow>`
        SELECT id, name, bio, timezone, avatar_key, updated_at
        FROM host_settings
        WHERE id = 1
      `
      return mapHostSettings(rows[0]!)
    })
  )

export const dbUpdateHostAvatarKey = (
  avatarKey: string
): Effect.Effect<
  { readonly previousAvatarKey: string; readonly settings: HostSettings },
  InternalError,
  WorkerEnv
> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const existingRows = yield* sql<{ readonly avatar_key: string }>`
        SELECT avatar_key FROM host_settings WHERE id = 1 LIMIT 1
      `
      const previousAvatarKey = existingRows[0]?.avatar_key ?? ""
      const nowIso = new Date().toISOString()
      yield* sql`
        INSERT INTO host_settings (id, name, bio, timezone, avatar_key, updated_at)
        VALUES (1, 'Owner', '', 'Asia/Tokyo', ${avatarKey}, ${nowIso})
        ON CONFLICT(id) DO UPDATE SET
          avatar_key = excluded.avatar_key,
          updated_at = excluded.updated_at
      `
      const rows = yield* sql<HostSettingsRow>`
        SELECT id, name, bio, timezone, avatar_key, updated_at
        FROM host_settings
        WHERE id = 1
      `
      return {
        previousAvatarKey,
        settings: mapHostSettings(rows[0]!)
      }
    })
  )

export const dbListEventTypes = (options?: {
  readonly activeOnly?: boolean
}): Effect.Effect<ReadonlyArray<EventType>, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const rows = options?.activeOnly
        ? yield* sql<EventTypeRow>`
            SELECT * FROM event_types
            WHERE is_active = 1
            ORDER BY duration_minutes ASC, created_at ASC
          `
        : yield* sql<EventTypeRow>`
            SELECT * FROM event_types
            ORDER BY created_at ASC
          `
      return rows.map(mapEventType)
    })
  )

export const dbGetEventTypeBySlug = (
  slug: string,
  options?: { readonly activeOnly?: boolean }
): Effect.Effect<EventType | null, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const rows = options?.activeOnly
        ? yield* sql<EventTypeRow>`
            SELECT * FROM event_types WHERE slug = ${slug} AND is_active = 1 LIMIT 1
          `
        : yield* sql<EventTypeRow>`
            SELECT * FROM event_types WHERE slug = ${slug} LIMIT 1
          `
      return rows[0] ? mapEventType(rows[0]) : null
    })
  )

export const dbGetEventTypeById = (
  id: string
): Effect.Effect<EventType | null, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const rows = yield* sql<EventTypeRow>`
        SELECT * FROM event_types WHERE id = ${id} LIMIT 1
      `
      return rows[0] ? mapEventType(rows[0]) : null
    })
  )

export const dbCreateEventType = (input: {
  readonly slug: string
  readonly title: string
  readonly description: string
  readonly durationMinutes: number
  readonly durationOptions: ReadonlyArray<number>
  readonly slotIntervalMinutes: number
  readonly bufferBeforeMinutes: number
  readonly bufferAfterMinutes: number
  readonly minNoticeMinutes: number
  readonly maxDaysAhead: number
  readonly locationType: LocationType
  readonly location: string
  readonly color: string
  readonly allowWeekends: boolean
  readonly requiresApproval: boolean
  readonly availabilityScheduleId: string
  readonly isActive: boolean
}): Effect.Effect<EventType, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const id = generateId("evt")
      const nowIso = new Date().toISOString()
      const durationOptionsJson = JSON.stringify(input.durationOptions)
      yield* sql`
        INSERT INTO event_types (
          id, slug, title, description,
          duration_minutes, duration_options, slot_interval_minutes,
          buffer_before_minutes, buffer_after_minutes,
          min_notice_minutes, max_days_ahead,
          location_type, location, color, allow_weekends, requires_approval, availability_schedule_id, is_active,
          created_at, updated_at
        ) VALUES (
          ${id}, ${input.slug}, ${input.title}, ${input.description},
          ${input.durationMinutes}, ${durationOptionsJson}, ${input.slotIntervalMinutes},
          ${input.bufferBeforeMinutes}, ${input.bufferAfterMinutes},
          ${input.minNoticeMinutes}, ${input.maxDaysAhead},
          ${input.locationType}, ${input.location}, ${input.color}, ${input.allowWeekends ? 1 : 0}, ${input.requiresApproval ? 1 : 0}, ${input.availabilityScheduleId}, ${input.isActive ? 1 : 0},
          ${nowIso}, ${nowIso}
        )
      `
      const rows = yield* sql<EventTypeRow>`SELECT * FROM event_types WHERE id = ${id}`
      return mapEventType(rows[0]!)
    })
  )

export const dbUpdateEventType = (
  existing: EventType,
  patch: UpdateEventTypePayload
): Effect.Effect<EventType, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const nowIso = new Date().toISOString()
      const slug = patch.slug ?? existing.slug
      const title = patch.title ?? existing.title
      const description = patch.description ?? existing.description
      const durationMinutes = patch.durationMinutes ?? existing.durationMinutes
      const durationOptions = patch.durationOptions ?? existing.durationOptions
      const durationOptionsJson = JSON.stringify(durationOptions)
      const slotIntervalMinutes = patch.slotIntervalMinutes ?? existing.slotIntervalMinutes
      const bufferBeforeMinutes = patch.bufferBeforeMinutes ?? existing.bufferBeforeMinutes
      const bufferAfterMinutes = patch.bufferAfterMinutes ?? existing.bufferAfterMinutes
      const minNoticeMinutes = patch.minNoticeMinutes ?? existing.minNoticeMinutes
      const maxDaysAhead = patch.maxDaysAhead ?? existing.maxDaysAhead
      const locationType = patch.locationType ?? existing.locationType
      const location = patch.location ?? existing.location
      const color = patch.color ?? existing.color
      const allowWeekends = patch.allowWeekends ?? existing.allowWeekends
      const requiresApproval = patch.requiresApproval ?? existing.requiresApproval
      const availabilityScheduleId =
        patch.availabilityScheduleId ?? existing.availabilityScheduleId
      const isActive = patch.isActive ?? existing.isActive

      yield* sql`
        UPDATE event_types SET
          slug = ${slug},
          title = ${title},
          description = ${description},
          duration_minutes = ${durationMinutes},
          duration_options = ${durationOptionsJson},
          slot_interval_minutes = ${slotIntervalMinutes},
          buffer_before_minutes = ${bufferBeforeMinutes},
          buffer_after_minutes = ${bufferAfterMinutes},
          min_notice_minutes = ${minNoticeMinutes},
          max_days_ahead = ${maxDaysAhead},
          location_type = ${locationType},
          location = ${location},
          color = ${color},
          allow_weekends = ${allowWeekends ? 1 : 0},
          requires_approval = ${requiresApproval ? 1 : 0},
          availability_schedule_id = ${availabilityScheduleId},
          is_active = ${isActive ? 1 : 0},
          updated_at = ${nowIso}
        WHERE id = ${existing.id}
      `
      const rows = yield* sql<EventTypeRow>`SELECT * FROM event_types WHERE id = ${existing.id}`
      return mapEventType(rows[0]!)
    })
  )

export const dbCountBookingsForEventType = (
  eventTypeId: string
): Effect.Effect<number, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const rows = yield* sql<{ readonly cnt: number }>`
        SELECT COUNT(*) as cnt FROM bookings WHERE event_type_id = ${eventTypeId}
      `
      return rows[0]?.cnt ?? 0
    })
  )

export const dbDeleteEventType = (
  id: string
): Effect.Effect<boolean, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const existing = yield* sql<{ readonly id: string }>`
        SELECT id FROM event_types WHERE id = ${id} LIMIT 1
      `
      if (existing.length === 0) return false
      yield* sql`DELETE FROM event_types WHERE id = ${id}`
      return true
    })
  )

export const dbListAvailabilitySchedules = (): Effect.Effect<
  ReadonlyArray<AvailabilityScheduleItem>,
  InternalError,
  WorkerEnv
> =>
  withSql((sql) =>
    Effect.gen(function* () {
      let schedRows = yield* sql<AvailabilityScheduleRow>`
        SELECT id, name, is_default, created_at, updated_at
        FROM availability_schedules
        ORDER BY is_default DESC, created_at ASC
      `
      if (schedRows.length === 0) {
        const nowIso = new Date().toISOString()
        yield* sql`
          INSERT OR IGNORE INTO availability_schedules (id, name, is_default, created_at, updated_at)
          VALUES ('sched_default', '基本スケジュール', 1, ${nowIso}, ${nowIso})
        `
        schedRows = yield* sql<AvailabilityScheduleRow>`
          SELECT id, name, is_default, created_at, updated_at
          FROM availability_schedules
          ORDER BY is_default DESC, created_at ASC
        `
      }
      const ruleRows = yield* sql<AvailabilityRuleRow>`
        SELECT id, schedule_id, day_of_week, start_time, end_time
        FROM availability_rules
        ORDER BY day_of_week ASC, start_time ASC
      `
      const rulesBySchedule = new Map<string, Array<AvailabilityRule>>()
      for (const row of ruleRows) {
        const list = rulesBySchedule.get(row.schedule_id) ?? []
        list.push(mapAvailabilityRule(row))
        rulesBySchedule.set(row.schedule_id, list)
      }
      return schedRows.map((s) => ({
        id: s.id,
        name: s.name,
        isDefault: s.is_default === 1,
        rules: rulesBySchedule.get(s.id) ?? [],
        createdAt: s.created_at,
        updatedAt: s.updated_at
      }))
    })
  )

export const dbGetAvailabilityScheduleById = (
  id: string
): Effect.Effect<AvailabilityScheduleItem | null, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const schedRows = yield* sql<AvailabilityScheduleRow>`
        SELECT id, name, is_default, created_at, updated_at
        FROM availability_schedules
        WHERE id = ${id}
        LIMIT 1
      `
      const sched = schedRows[0]
      if (!sched) return null
      const ruleRows = yield* sql<AvailabilityRuleRow>`
        SELECT id, schedule_id, day_of_week, start_time, end_time
        FROM availability_rules
        WHERE schedule_id = ${id}
        ORDER BY day_of_week ASC, start_time ASC
      `
      return {
        id: sched.id,
        name: sched.name,
        isDefault: sched.is_default === 1,
        rules: ruleRows.map(mapAvailabilityRule),
        createdAt: sched.created_at,
        updatedAt: sched.updated_at
      }
    })
  )

export const dbGetDefaultAvailabilityScheduleId = (): Effect.Effect<
  string,
  InternalError,
  WorkerEnv
> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const rows = yield* sql<{ readonly id: string }>`
        SELECT id FROM availability_schedules
        ORDER BY is_default DESC, created_at ASC
        LIMIT 1
      `
      if (rows[0]?.id) return rows[0].id
      const nowIso = new Date().toISOString()
      yield* sql`
        INSERT OR IGNORE INTO availability_schedules (id, name, is_default, created_at, updated_at)
        VALUES ('sched_default', '基本スケジュール', 1, ${nowIso}, ${nowIso})
      `
      return "sched_default"
    })
  )

export const dbCreateAvailabilitySchedule = (input: {
  readonly name: string
  readonly isDefault: boolean
  readonly rules: ReadonlyArray<AvailabilityRuleInput>
}): Effect.Effect<AvailabilityScheduleItem, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const id = generateId("sched")
      const nowIso = new Date().toISOString()
      const statements: Array<Statement.Statement<any>> = []
      if (input.isDefault) {
        statements.push(sql`UPDATE availability_schedules SET is_default = 0`)
      }
      statements.push(sql`
        INSERT INTO availability_schedules (id, name, is_default, created_at, updated_at)
        VALUES (${id}, ${input.name}, ${input.isDefault ? 1 : 0}, ${nowIso}, ${nowIso})
      `)
      for (const r of input.rules) {
        const ruleId = generateId("avail")
        statements.push(sql`
          INSERT INTO availability_rules (id, schedule_id, day_of_week, start_time, end_time)
          VALUES (${ruleId}, ${id}, ${r.dayOfWeek}, ${r.startTime}, ${r.endTime})
        `)
      }
      yield* sql.batch(statements)
      const ruleRows = yield* sql<AvailabilityRuleRow>`
        SELECT id, schedule_id, day_of_week, start_time, end_time
        FROM availability_rules
        WHERE schedule_id = ${id}
        ORDER BY day_of_week ASC, start_time ASC
      `
      return {
        id,
        name: input.name,
        isDefault: input.isDefault,
        rules: ruleRows.map(mapAvailabilityRule),
        createdAt: nowIso,
        updatedAt: nowIso
      }
    })
  )

export const dbUpdateAvailabilitySchedule = (
  id: string,
  patch: { readonly name?: string; readonly isDefault?: boolean }
): Effect.Effect<AvailabilityScheduleItem | null, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const existingRows = yield* sql<AvailabilityScheduleRow>`
        SELECT id, name, is_default, created_at, updated_at
        FROM availability_schedules
        WHERE id = ${id}
        LIMIT 1
      `
      const existing = existingRows[0]
      if (!existing) return null

      const nowIso = new Date().toISOString()
      const nextName = patch.name ?? existing.name
      const nextDefault = patch.isDefault !== undefined ? patch.isDefault : existing.is_default === 1

      const statements: Array<Statement.Statement<any>> = []
      if (patch.isDefault === true) {
        statements.push(sql`UPDATE availability_schedules SET is_default = 0`)
      }
      statements.push(sql`
        UPDATE availability_schedules SET
          name = ${nextName},
          is_default = ${nextDefault ? 1 : 0},
          updated_at = ${nowIso}
        WHERE id = ${id}
      `)
      yield* sql.batch(statements)

      const ruleRows = yield* sql<AvailabilityRuleRow>`
        SELECT id, schedule_id, day_of_week, start_time, end_time
        FROM availability_rules
        WHERE schedule_id = ${id}
        ORDER BY day_of_week ASC, start_time ASC
      `
      return {
        id: existing.id,
        name: nextName,
        isDefault: nextDefault,
        rules: ruleRows.map(mapAvailabilityRule),
        createdAt: existing.created_at,
        updatedAt: nowIso
      }
    })
  )

export const dbCountEventTypesForSchedule = (
  scheduleId: string
): Effect.Effect<number, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const rows = yield* sql<{ readonly cnt: number }>`
        SELECT COUNT(*) as cnt FROM event_types WHERE availability_schedule_id = ${scheduleId}
      `
      return rows[0]?.cnt ?? 0
    })
  )

export const dbDeleteAvailabilitySchedule = (
  id: string
): Effect.Effect<boolean, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const existing = yield* sql<{ readonly id: string }>`
        SELECT id FROM availability_schedules WHERE id = ${id} LIMIT 1
      `
      if (existing.length === 0) return false
      yield* sql.batch([
        sql`DELETE FROM availability_rules WHERE schedule_id = ${id}`,
        sql`DELETE FROM availability_schedules WHERE id = ${id}`
      ])
      return true
    })
  )

export const dbListAvailabilityRulesForSchedule = (
  scheduleId: string
): Effect.Effect<ReadonlyArray<AvailabilityRule>, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const exists = yield* sql<{ readonly id: string }>`
        SELECT id FROM availability_schedules WHERE id = ${scheduleId} LIMIT 1
      `
      let targetId = scheduleId
      if (exists.length === 0) {
        const def = yield* sql<{ readonly id: string }>`
          SELECT id FROM availability_schedules
          ORDER BY is_default DESC, created_at ASC
          LIMIT 1
        `
        targetId = def[0]?.id ?? "sched_default"
      }
      const rows = yield* sql<AvailabilityRuleRow>`
        SELECT id, schedule_id, day_of_week, start_time, end_time
        FROM availability_rules
        WHERE schedule_id = ${targetId}
        ORDER BY day_of_week ASC, start_time ASC
      `
      return rows.map(mapAvailabilityRule)
    })
  )

export const dbReplaceScheduleRules = (
  scheduleId: string,
  rules: ReadonlyArray<AvailabilityRuleInput>
): Effect.Effect<ReadonlyArray<AvailabilityRule> | null, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const exists = yield* sql<{ readonly id: string }>`
        SELECT id FROM availability_schedules WHERE id = ${scheduleId} LIMIT 1
      `
      if (exists.length === 0) return null
      const nowIso = new Date().toISOString()
      const statements: Array<Statement.Statement<any>> = [
        sql`DELETE FROM availability_rules WHERE schedule_id = ${scheduleId}`,
        ...rules.map((r) => {
          const id = generateId("avail")
          return sql`
            INSERT INTO availability_rules (id, schedule_id, day_of_week, start_time, end_time)
            VALUES (${id}, ${scheduleId}, ${r.dayOfWeek}, ${r.startTime}, ${r.endTime})
          `
        }),
        sql`UPDATE availability_schedules SET updated_at = ${nowIso} WHERE id = ${scheduleId}`
      ]
      yield* sql.batch(statements)
      const rows = yield* sql<AvailabilityRuleRow>`
        SELECT id, schedule_id, day_of_week, start_time, end_time
        FROM availability_rules
        WHERE schedule_id = ${scheduleId}
        ORDER BY day_of_week ASC, start_time ASC
      `
      return rows.map(mapAvailabilityRule)
    })
  )

export const dbListDateOverrides = (): Effect.Effect<
  ReadonlyArray<DateOverride>,
  InternalError,
  WorkerEnv
> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const rows = yield* sql<DateOverrideRow>`
        SELECT id, date, is_unavailable, start_time, end_time, reason
        FROM date_overrides
        ORDER BY date ASC
      `
      return rows.map(mapDateOverride)
    })
  )

export const dbUpsertDateOverride = (
  payload: UpsertDateOverridePayload
): Effect.Effect<DateOverride, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const id = generateId("ovr")
      yield* sql`
        INSERT INTO date_overrides (id, date, is_unavailable, start_time, end_time, reason)
        VALUES (
          ${id},
          ${payload.date},
          ${payload.isUnavailable ? 1 : 0},
          ${payload.isUnavailable ? null : payload.startTime},
          ${payload.isUnavailable ? null : payload.endTime},
          ${payload.reason}
        )
        ON CONFLICT(date) DO UPDATE SET
          is_unavailable = excluded.is_unavailable,
          start_time = excluded.start_time,
          end_time = excluded.end_time,
          reason = excluded.reason
      `
      const rows = yield* sql<DateOverrideRow>`
        SELECT id, date, is_unavailable, start_time, end_time, reason
        FROM date_overrides
        WHERE date = ${payload.date}
        LIMIT 1
      `
      return mapDateOverride(rows[0]!)
    })
  )

export const dbDeleteDateOverride = (
  id: string
): Effect.Effect<boolean, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const existing = yield* sql<{ readonly id: string }>`
        SELECT id FROM date_overrides WHERE id = ${id} LIMIT 1
      `
      if (existing.length === 0) return false
      yield* sql`DELETE FROM date_overrides WHERE id = ${id}`
      return true
    })
  )

export const dbListConfirmedBookingIntervals = (
  rangeStartIso: string,
  rangeEndIso: string
): Effect.Effect<ReadonlyArray<ExistingBookingInterval>, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const rows = yield* sql<{
        readonly start_at: string
        readonly end_at: string
        readonly blocked_start_at: string
        readonly blocked_end_at: string
      }>`
        SELECT start_at, end_at, blocked_start_at, blocked_end_at
        FROM bookings
        WHERE status IN ('confirmed', 'pending')
          AND blocked_start_at < ${rangeEndIso}
          AND blocked_end_at > ${rangeStartIso}
        ORDER BY start_at ASC
      `
      return rows.map((r) => ({
        startAt: r.start_at,
        endAt: r.end_at,
        blockedStartAt: r.blocked_start_at,
        blockedEndAt: r.blocked_end_at
      }))
    })
  )

/**
 * Atomically inserts a booking only if no confirmed or pending booking overlaps with it
 * (respecting both existing and new booking buffer windows).
 */
export const dbCreateBookingAtomic = (input: {
  readonly eventType: EventType
  readonly durationMinutes: number
  readonly host: HostSettings
  readonly attendeeName: string
  readonly attendeeEmail: string
  readonly attendeeTimezone: string
  readonly notes: string
  readonly startAt: string
  readonly endAt: string
  readonly blockedStartAt: string
  readonly blockedEndAt: string
  readonly status: "pending" | "confirmed"
}): Effect.Effect<BookingDetail | null, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const id = generateId("bkg")
      const uid = generateId("bk")
      const nowIso = new Date().toISOString()
      const approvedAt = input.status === "confirmed" ? nowIso : null

      yield* sql`
        INSERT INTO bookings (
          id, uid, event_type_id,
          event_title, event_duration_minutes, event_location_type, event_location,
          attendee_name, attendee_email, attendee_timezone, notes,
          start_at, end_at, blocked_start_at, blocked_end_at,
          status, cancel_reason, cancelled_by, reschedule_reason, approved_at,
          created_at, updated_at
        )
        SELECT
          ${id}, ${uid}, ${input.eventType.id},
          ${input.eventType.title}, ${input.durationMinutes}, ${input.eventType.locationType}, ${input.eventType.location},
          ${input.attendeeName}, ${input.attendeeEmail}, ${input.attendeeTimezone}, ${input.notes},
          ${input.startAt}, ${input.endAt}, ${input.blockedStartAt}, ${input.blockedEndAt},
          ${input.status}, NULL, NULL, NULL, ${approvedAt},
          ${nowIso}, ${nowIso}
        WHERE NOT EXISTS (
          SELECT 1 FROM bookings
          WHERE status IN ('confirmed', 'pending')
            AND (
              (blocked_start_at < ${input.endAt} AND blocked_end_at > ${input.startAt})
              OR (start_at < ${input.blockedEndAt} AND end_at > ${input.blockedStartAt})
            )
        )
      `

      const rows = yield* sql<BookingRow>`
        SELECT b.*, et.slug AS event_type_slug, et.requires_approval AS event_requires_approval
        FROM bookings b
        LEFT JOIN event_types et ON et.id = b.event_type_id
        WHERE b.id = ${id}
        LIMIT 1
      `
      if (rows.length === 0) {
        return null
      }
      return mapBooking(rows[0]!, input.host)
    })
  )

export const dbSetBookingGoogleEvent = (
  bookingId: string,
  ref: BookingGoogleEventRef,
  meetingUrl?: string
): Effect.Effect<void, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      if (meetingUrl) {
        yield* sql`
          UPDATE bookings SET
            google_account_id = ${ref.googleAccountId},
            google_calendar_id = ${ref.googleCalendarId},
            google_event_id = ${ref.googleEventId},
            event_location = ${meetingUrl}
          WHERE id = ${bookingId}
        `
      } else {
        yield* sql`
          UPDATE bookings SET
            google_account_id = ${ref.googleAccountId},
            google_calendar_id = ${ref.googleCalendarId},
            google_event_id = ${ref.googleEventId}
          WHERE id = ${bookingId}
        `
      }
    })
  )

export const dbGetBookingGoogleEventRef = (
  bookingId: string
): Effect.Effect<BookingGoogleEventRef | null, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const rows = yield* sql<{
        readonly google_account_id: string | null
        readonly google_calendar_id: string | null
        readonly google_event_id: string | null
      }>`
        SELECT google_account_id, google_calendar_id, google_event_id
        FROM bookings
        WHERE id = ${bookingId}
        LIMIT 1
      `
      const row = rows[0]
      if (!row?.google_account_id || !row.google_calendar_id || !row.google_event_id) {
        return null
      }
      return {
        googleAccountId: row.google_account_id,
        googleCalendarId: row.google_calendar_id,
        googleEventId: row.google_event_id
      }
    })
  )

export const dbGetBookingByUid = (
  uid: string,
  host: HostSettings
): Effect.Effect<BookingDetail | null, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const rows = yield* sql<BookingRow>`
        SELECT b.*, et.slug AS event_type_slug, et.requires_approval AS event_requires_approval
        FROM bookings b
        LEFT JOIN event_types et ON et.id = b.event_type_id
        WHERE b.uid = ${uid}
        LIMIT 1
      `
      return rows[0] ? mapBooking(rows[0], host) : null
    })
  )

export const dbGetBookingById = (
  id: string,
  host: HostSettings
): Effect.Effect<BookingDetail | null, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const rows = yield* sql<BookingRow>`
        SELECT b.*, et.slug AS event_type_slug, et.requires_approval AS event_requires_approval
        FROM bookings b
        LEFT JOIN event_types et ON et.id = b.event_type_id
        WHERE b.id = ${id}
        LIMIT 1
      `
      return rows[0] ? mapBooking(rows[0], host) : null
    })
  )

export const dbListBookings = (
  filter: BookingFilter,
  host: HostSettings
): Effect.Effect<ReadonlyArray<BookingDetail>, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const nowIso = new Date().toISOString()
      let rows: ReadonlyArray<BookingRow>
      switch (filter) {
        case "upcoming":
          rows = yield* sql<BookingRow>`
            SELECT b.*, et.slug AS event_type_slug, et.requires_approval AS event_requires_approval
            FROM bookings b
            LEFT JOIN event_types et ON et.id = b.event_type_id
            WHERE b.status IN ('confirmed', 'pending') AND b.end_at >= ${nowIso}
            ORDER BY CASE WHEN b.status = 'pending' THEN 0 ELSE 1 END ASC, b.start_at ASC
          `
          break
        case "pending":
          rows = yield* sql<BookingRow>`
            SELECT b.*, et.slug AS event_type_slug, et.requires_approval AS event_requires_approval
            FROM bookings b
            LEFT JOIN event_types et ON et.id = b.event_type_id
            WHERE b.status = 'pending'
            ORDER BY b.start_at ASC
          `
          break
        case "reschedule_requested":
          rows = yield* sql<BookingRow>`
            SELECT b.*, et.slug AS event_type_slug, et.requires_approval AS event_requires_approval
            FROM bookings b
            LEFT JOIN event_types et ON et.id = b.event_type_id
            WHERE b.status = 'reschedule_requested'
            ORDER BY b.updated_at DESC
          `
          break
        case "past":
          rows = yield* sql<BookingRow>`
            SELECT b.*, et.slug AS event_type_slug, et.requires_approval AS event_requires_approval
            FROM bookings b
            LEFT JOIN event_types et ON et.id = b.event_type_id
            WHERE b.status = 'confirmed' AND b.end_at < ${nowIso}
            ORDER BY b.start_at DESC
          `
          break
        case "cancelled":
          rows = yield* sql<BookingRow>`
            SELECT b.*, et.slug AS event_type_slug, et.requires_approval AS event_requires_approval
            FROM bookings b
            LEFT JOIN event_types et ON et.id = b.event_type_id
            WHERE b.status = 'cancelled'
            ORDER BY b.updated_at DESC
          `
          break
        case "all":
          rows = yield* sql<BookingRow>`
            SELECT b.*, et.slug AS event_type_slug, et.requires_approval AS event_requires_approval
            FROM bookings b
            LEFT JOIN event_types et ON et.id = b.event_type_id
            ORDER BY b.start_at DESC
          `
          break
      }
      return rows.map((r) => mapBooking(r, host))
    })
  )

export const dbCancelBooking = (input: {
  readonly id: string
  readonly reason: string
  readonly cancelledBy: "attendee" | "host"
  readonly host: HostSettings
}): Effect.Effect<BookingDetail | null, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const nowIso = new Date().toISOString()
      yield* sql`
        UPDATE bookings SET
          status = 'cancelled',
          cancel_reason = ${input.reason},
          cancelled_by = ${input.cancelledBy},
          updated_at = ${nowIso}
        WHERE id = ${input.id} AND status IN ('pending', 'confirmed', 'reschedule_requested')
      `
      const rows = yield* sql<BookingRow>`
        SELECT b.*, et.slug AS event_type_slug, et.requires_approval AS event_requires_approval
        FROM bookings b
        LEFT JOIN event_types et ON et.id = b.event_type_id
        WHERE b.id = ${input.id}
        LIMIT 1
      `
      return rows[0] ? mapBooking(rows[0], input.host) : null
    })
  )

export const dbApproveBooking = (
  id: string,
  host: HostSettings
): Effect.Effect<BookingDetail | null, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const nowIso = new Date().toISOString()
      yield* sql`
        UPDATE bookings SET
          status = 'confirmed',
          approved_at = ${nowIso},
          updated_at = ${nowIso}
        WHERE id = ${id} AND status = 'pending'
      `
      const rows = yield* sql<BookingRow>`
        SELECT b.*, et.slug AS event_type_slug, et.requires_approval AS event_requires_approval
        FROM bookings b
        LEFT JOIN event_types et ON et.id = b.event_type_id
        WHERE b.id = ${id}
        LIMIT 1
      `
      return rows[0] ? mapBooking(rows[0], host) : null
    })
  )

export const dbRequestRescheduleBooking = (input: {
  readonly id: string
  readonly reason: string
  readonly host: HostSettings
}): Effect.Effect<BookingDetail | null, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const nowIso = new Date().toISOString()
      const reason = input.reason || null
      yield* sql`
        UPDATE bookings SET
          status = 'reschedule_requested',
          reschedule_reason = ${reason},
          google_account_id = NULL,
          google_calendar_id = NULL,
          google_event_id = NULL,
          event_location = CASE WHEN event_location_type = 'google_meet' THEN '' ELSE event_location END,
          updated_at = ${nowIso}
        WHERE id = ${input.id} AND status IN ('pending', 'confirmed')
      `
      const rows = yield* sql<BookingRow>`
        SELECT b.*, et.slug AS event_type_slug, et.requires_approval AS event_requires_approval
        FROM bookings b
        LEFT JOIN event_types et ON et.id = b.event_type_id
        WHERE b.id = ${input.id}
        LIMIT 1
      `
      return rows[0] ? mapBooking(rows[0], input.host) : null
    })
  )

export const dbRescheduleBookingAtomic = (input: {
  readonly id: string
  readonly host: HostSettings
  readonly attendeeTimezone: string
  readonly startAt: string
  readonly endAt: string
  readonly blockedStartAt: string
  readonly blockedEndAt: string
  readonly nextStatus: "pending" | "confirmed"
}): Effect.Effect<BookingDetail | null, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const nowIso = new Date().toISOString()
      const approvedAt = input.nextStatus === "confirmed" ? nowIso : null

      yield* sql`
        UPDATE bookings SET
          start_at = ${input.startAt},
          end_at = ${input.endAt},
          blocked_start_at = ${input.blockedStartAt},
          blocked_end_at = ${input.blockedEndAt},
          attendee_timezone = ${input.attendeeTimezone},
          status = ${input.nextStatus},
          reschedule_reason = NULL,
          approved_at = ${approvedAt},
          updated_at = ${nowIso}
        WHERE id = ${input.id}
          AND status = 'reschedule_requested'
          AND NOT EXISTS (
            SELECT 1 FROM bookings
            WHERE id != ${input.id}
              AND status IN ('confirmed', 'pending')
              AND (
                (blocked_start_at < ${input.endAt} AND blocked_end_at > ${input.startAt})
                OR (start_at < ${input.blockedEndAt} AND end_at > ${input.blockedStartAt})
              )
          )
      `

      const rows = yield* sql<BookingRow>`
        SELECT b.*, et.slug AS event_type_slug, et.requires_approval AS event_requires_approval
        FROM bookings b
        LEFT JOIN event_types et ON et.id = b.event_type_id
        WHERE b.id = ${input.id}
        LIMIT 1
      `
      const row = rows[0]
      if (!row || row.status !== input.nextStatus || row.start_at !== input.startAt) {
        return null
      }
      return mapBooking(row, input.host)
    })
  )

// ---------------------------------------------------------------------------
// Google Calendar multi-account repository
// ---------------------------------------------------------------------------

export const dbListGoogleAccounts = (): Effect.Effect<
  ReadonlyArray<GoogleCalendarAccount>,
  InternalError,
  WorkerEnv
> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const accountRows = yield* sql<GoogleAccountRow>`
        SELECT * FROM google_calendar_accounts ORDER BY created_at ASC
      `
      if (accountRows.length === 0) return []
      const calendarRows = yield* sql<GoogleCalendarRow>`
        SELECT * FROM google_calendars ORDER BY is_primary DESC, summary ASC
      `
      const byAccount = new Map<string, Array<GoogleCalendarItem>>()
      for (const row of calendarRows) {
        const list = byAccount.get(row.account_id) ?? []
        list.push(mapGoogleCalendar(row))
        byAccount.set(row.account_id, list)
      }
      return accountRows.map((a) => mapGoogleAccountPublic(a, byAccount.get(a.id) ?? []))
    })
  )

export const dbGetGoogleAccountById = (
  id: string
): Effect.Effect<GoogleCalendarAccount | null, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const accountRows = yield* sql<GoogleAccountRow>`
        SELECT * FROM google_calendar_accounts WHERE id = ${id} LIMIT 1
      `
      if (accountRows.length === 0) return null
      const calendarRows = yield* sql<GoogleCalendarRow>`
        SELECT * FROM google_calendars
        WHERE account_id = ${id}
        ORDER BY is_primary DESC, summary ASC
      `
      return mapGoogleAccountPublic(accountRows[0]!, calendarRows.map(mapGoogleCalendar))
    })
  )

export const dbGetGoogleAccountRecordById = (
  id: string
): Effect.Effect<GoogleAccountRecord | null, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const rows = yield* sql<GoogleAccountRow>`
        SELECT * FROM google_calendar_accounts WHERE id = ${id} LIMIT 1
      `
      return rows[0] ? mapGoogleAccountRecord(rows[0]) : null
    })
  )

export const dbListGoogleAccountsWithConflictCalendars = (): Effect.Effect<
  ReadonlyArray<{
    readonly account: GoogleAccountRecord
    readonly calendarIds: ReadonlyArray<string>
  }>,
  InternalError,
  WorkerEnv
> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const calendarRows = yield* sql<{
        readonly account_id: string
        readonly calendar_id: string
      }>`
        SELECT account_id, calendar_id
        FROM google_calendars
        WHERE check_conflicts = 1
      `
      if (calendarRows.length === 0) return []
      const accountRows = yield* sql<GoogleAccountRow>`
        SELECT * FROM google_calendar_accounts
      `
      const calendarMap = new Map<string, Array<string>>()
      for (const c of calendarRows) {
        const list = calendarMap.get(c.account_id) ?? []
        list.push(c.calendar_id)
        calendarMap.set(c.account_id, list)
      }
      const results: Array<{
        readonly account: GoogleAccountRecord
        readonly calendarIds: ReadonlyArray<string>
      }> = []
      for (const row of accountRows) {
        const ids = calendarMap.get(row.id)
        if (ids && ids.length > 0) {
          results.push({
            account: mapGoogleAccountRecord(row),
            calendarIds: ids
          })
        }
      }
      return results
    })
  )

export const dbGetWriteTargetGoogleAccount = (): Effect.Effect<
  GoogleAccountRecord | null,
  InternalError,
  WorkerEnv
> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const rows = yield* sql<GoogleAccountRow>`
        SELECT * FROM google_calendar_accounts WHERE is_write_target = 1 LIMIT 1
      `
      return rows[0] ? mapGoogleAccountRecord(rows[0]) : null
    })
  )

export const dbUpsertGoogleAccount = (input: {
  readonly googleSub: string
  readonly email: string
  readonly displayName: string
  readonly accessToken: string
  readonly refreshToken: string
  readonly tokenExpiresAt: string
  readonly scope: string
}): Effect.Effect<GoogleAccountRecord, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const nowIso = new Date().toISOString()
      const existingRows = yield* sql<GoogleAccountRow>`
        SELECT * FROM google_calendar_accounts WHERE google_sub = ${input.googleSub} LIMIT 1
      `
      if (existingRows.length > 0) {
        const existing = existingRows[0]!
        const nextRefresh = input.refreshToken || existing.refresh_token
        yield* sql`
          UPDATE google_calendar_accounts SET
            email = ${input.email},
            display_name = ${input.displayName},
            access_token = ${input.accessToken},
            refresh_token = ${nextRefresh},
            token_expires_at = ${input.tokenExpiresAt},
            scope = ${input.scope},
            updated_at = ${nowIso}
          WHERE id = ${existing.id}
        `
        const updated = yield* sql<GoogleAccountRow>`
          SELECT * FROM google_calendar_accounts WHERE id = ${existing.id} LIMIT 1
        `
        return mapGoogleAccountRecord(updated[0]!)
      }

      const writeTargetCount = yield* sql<{ readonly cnt: number }>`
        SELECT COUNT(*) as cnt FROM google_calendar_accounts WHERE is_write_target = 1
      `
      const shouldBeWriteTarget = (writeTargetCount[0]?.cnt ?? 0) === 0 ? 1 : 0
      const id = generateId("gacc")

      yield* sql`
        INSERT INTO google_calendar_accounts (
          id, google_sub, email, display_name,
          access_token, refresh_token, token_expires_at, scope,
          is_write_target, write_calendar_id,
          created_at, updated_at
        ) VALUES (
          ${id}, ${input.googleSub}, ${input.email}, ${input.displayName},
          ${input.accessToken}, ${input.refreshToken}, ${input.tokenExpiresAt}, ${input.scope},
          ${shouldBeWriteTarget}, 'primary',
          ${nowIso}, ${nowIso}
        )
      `
      const inserted = yield* sql<GoogleAccountRow>`
        SELECT * FROM google_calendar_accounts WHERE id = ${id} LIMIT 1
      `
      return mapGoogleAccountRecord(inserted[0]!)
    })
  )

export const dbUpdateGoogleAccountTokens = (input: {
  readonly id: string
  readonly accessToken: string
  readonly tokenExpiresAt: string
  readonly refreshToken?: string
}): Effect.Effect<void, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const nowIso = new Date().toISOString()
      if (input.refreshToken) {
        yield* sql`
          UPDATE google_calendar_accounts SET
            access_token = ${input.accessToken},
            refresh_token = ${input.refreshToken},
            token_expires_at = ${input.tokenExpiresAt},
            updated_at = ${nowIso}
          WHERE id = ${input.id}
        `
      } else {
        yield* sql`
          UPDATE google_calendar_accounts SET
            access_token = ${input.accessToken},
            token_expires_at = ${input.tokenExpiresAt},
            updated_at = ${nowIso}
          WHERE id = ${input.id}
        `
      }
    })
  )

export const dbSyncGoogleCalendarsForAccount = (
  accountId: string,
  calendars: ReadonlyArray<{
    readonly calendarId: string
    readonly summary: string
    readonly isPrimary: boolean
    readonly accessRole: string
    readonly backgroundColor: string
  }>
): Effect.Effect<ReadonlyArray<GoogleCalendarItem>, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const nowIso = new Date().toISOString()
      const existing = yield* sql<GoogleCalendarRow>`
        SELECT * FROM google_calendars WHERE account_id = ${accountId}
      `
      const existingByCalId = new Map<string, GoogleCalendarRow>()
      for (const row of existing) {
        existingByCalId.set(row.calendar_id, row)
      }

      const incomingIds = new Set(calendars.map((c) => c.calendarId))
      const statements: Array<Statement.Statement<any>> = []

      for (const row of existing) {
        if (!incomingIds.has(row.calendar_id)) {
          statements.push(sql`DELETE FROM google_calendars WHERE id = ${row.id}`)
        }
      }

      for (const cal of calendars) {
        const prev = existingByCalId.get(cal.calendarId)
        if (prev) {
          statements.push(sql`
            UPDATE google_calendars SET
              summary = ${cal.summary},
              is_primary = ${cal.isPrimary ? 1 : 0},
              access_role = ${cal.accessRole},
              background_color = ${cal.backgroundColor},
              updated_at = ${nowIso}
            WHERE id = ${prev.id}
          `)
        } else {
          const id = generateId("gcal")
          const defaultCheckConflicts = cal.isPrimary ? 1 : 0
          statements.push(sql`
            INSERT INTO google_calendars (
              id, account_id, calendar_id, summary,
              is_primary, access_role, background_color, check_conflicts,
              created_at, updated_at
            ) VALUES (
              ${id}, ${accountId}, ${cal.calendarId}, ${cal.summary},
              ${cal.isPrimary ? 1 : 0}, ${cal.accessRole}, ${cal.backgroundColor}, ${defaultCheckConflicts},
              ${nowIso}, ${nowIso}
            )
          `)
        }
      }

      if (statements.length > 0) {
        yield* sql.batch(statements)
      }

      const rows = yield* sql<GoogleCalendarRow>`
        SELECT * FROM google_calendars
        WHERE account_id = ${accountId}
        ORDER BY is_primary DESC, summary ASC
      `
      return rows.map(mapGoogleCalendar)
    })
  )

export const dbUpdateGoogleAccountSettings = (
  id: string,
  patch: UpdateGoogleAccountPayload
): Effect.Effect<GoogleCalendarAccount | null, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const rows = yield* sql<GoogleAccountRow>`
        SELECT * FROM google_calendar_accounts WHERE id = ${id} LIMIT 1
      `
      if (rows.length === 0) return null
      const existing = rows[0]!
      const nowIso = new Date().toISOString()
      const nextWriteTarget =
        patch.isWriteTarget !== undefined ? (patch.isWriteTarget ? 1 : 0) : existing.is_write_target
      const nextWriteCalendarId = patch.writeCalendarId ?? existing.write_calendar_id

      const statements: Array<Statement.Statement<any>> = []
      if (patch.isWriteTarget === true) {
        statements.push(sql`UPDATE google_calendar_accounts SET is_write_target = 0`)
      }
      statements.push(sql`
        UPDATE google_calendar_accounts SET
          is_write_target = ${nextWriteTarget},
          write_calendar_id = ${nextWriteCalendarId},
          updated_at = ${nowIso}
        WHERE id = ${id}
      `)
      yield* sql.batch(statements)

      const updatedRows = yield* sql<GoogleAccountRow>`
        SELECT * FROM google_calendar_accounts WHERE id = ${id} LIMIT 1
      `
      const calendarRows = yield* sql<GoogleCalendarRow>`
        SELECT * FROM google_calendars
        WHERE account_id = ${id}
        ORDER BY is_primary DESC, summary ASC
      `
      return mapGoogleAccountPublic(updatedRows[0]!, calendarRows.map(mapGoogleCalendar))
    })
  )

export const dbDeleteGoogleAccount = (
  id: string
): Effect.Effect<boolean, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const existing = yield* sql<{ readonly id: string }>`
        SELECT id FROM google_calendar_accounts WHERE id = ${id} LIMIT 1
      `
      if (existing.length === 0) return false
      yield* sql.batch([
        sql`DELETE FROM google_calendars WHERE account_id = ${id}`,
        sql`DELETE FROM google_calendar_accounts WHERE id = ${id}`
      ])
      return true
    })
  )

export const dbUpdateGoogleCalendar = (
  id: string,
  checkConflicts: boolean
): Effect.Effect<GoogleCalendarItem | null, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const existing = yield* sql<GoogleCalendarRow>`
        SELECT * FROM google_calendars WHERE id = ${id} LIMIT 1
      `
      if (existing.length === 0) return null
      const nowIso = new Date().toISOString()
      yield* sql`
        UPDATE google_calendars SET
          check_conflicts = ${checkConflicts ? 1 : 0},
          updated_at = ${nowIso}
        WHERE id = ${id}
      `
      const updated = yield* sql<GoogleCalendarRow>`
        SELECT * FROM google_calendars WHERE id = ${id} LIMIT 1
      `
      return mapGoogleCalendar(updated[0]!)
    })
  )
