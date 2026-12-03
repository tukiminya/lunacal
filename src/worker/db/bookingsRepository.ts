import { Effect } from "effect"
import type { InternalError } from "../../shared/errors.ts"
import type {
  BookingDetail,
  BookingFilter,
  BookingStatus,
  EventType,
  HostSettings,
  LocationType
} from "../../shared/schemas.ts"
import type { ExistingBookingInterval } from "../domain/slots.ts"
import type { WorkerEnv } from "../env.ts"
import { generateId, withSql } from "./client.ts"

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

export interface BookingGoogleEventRef {
  readonly googleAccountId: string
  readonly googleCalendarId: string
  readonly googleEventId: string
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
      return rows[0] ? mapBooking(rows[0], input.host) : null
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
