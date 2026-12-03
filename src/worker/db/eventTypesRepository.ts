import { Effect } from "effect"
import type * as Statement from "effect/sql/Statement"
import { parseDurationOptionsJson } from "../../shared/duration.ts"
import type { InternalError } from "../../shared/errors.ts"
import type { EventType, LocationType, UpdateEventTypePayload } from "../../shared/schemas.ts"
import type { WorkerEnv } from "../env.ts"
import { generateId, withSql } from "./client.ts"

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
  readonly allow_weekends: number
  readonly requires_approval: number
  readonly availability_schedule_id?: string | null
  readonly sort_order?: number | null
  readonly is_active: number
  readonly created_at: string
  readonly updated_at: string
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
    allowWeekends: row.allow_weekends === 1,
    requiresApproval: (row.requires_approval ?? 0) === 1,
    availabilityScheduleId: row.availability_schedule_id || "sched_default",
    sortOrder: row.sort_order ?? 0,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

export const dbListEventTypes = (options?: {
  readonly activeOnly?: boolean
}): Effect.Effect<ReadonlyArray<EventType>, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const rows = options?.activeOnly
        ? yield* sql<EventTypeRow>`
            SELECT * FROM event_types
            WHERE is_active = 1
            ORDER BY sort_order ASC, created_at ASC
          `
        : yield* sql<EventTypeRow>`
            SELECT * FROM event_types
            ORDER BY sort_order ASC, created_at ASC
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
      const maxOrderRows = yield* sql<{ readonly next_order: number }>`
        SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_order FROM event_types
      `
      const nextSortOrder = maxOrderRows[0]?.next_order ?? 0
      yield* sql`
        INSERT INTO event_types (
          id, slug, title, description,
          duration_minutes, duration_options, slot_interval_minutes,
          buffer_before_minutes, buffer_after_minutes,
          min_notice_minutes, max_days_ahead,
          location_type, location, allow_weekends, requires_approval, availability_schedule_id,
          sort_order, is_active, created_at, updated_at
        ) VALUES (
          ${id}, ${input.slug}, ${input.title}, ${input.description},
          ${input.durationMinutes}, ${durationOptionsJson}, ${input.slotIntervalMinutes},
          ${input.bufferBeforeMinutes}, ${input.bufferAfterMinutes},
          ${input.minNoticeMinutes}, ${input.maxDaysAhead},
          ${input.locationType}, ${input.location}, ${input.allowWeekends ? 1 : 0}, ${input.requiresApproval ? 1 : 0}, ${input.availabilityScheduleId},
          ${nextSortOrder}, ${input.isActive ? 1 : 0}, ${nowIso}, ${nowIso}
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

export const dbReorderEventTypes = (
  orderedIds: ReadonlyArray<string>
): Effect.Effect<ReadonlyArray<EventType>, InternalError, WorkerEnv> =>
  withSql((sql) =>
    Effect.gen(function* () {
      const nowIso = new Date().toISOString()
      const statements: Array<Statement.Statement<unknown>> = orderedIds.map(
        (id, index) => sql`
          UPDATE event_types
          SET sort_order = ${index}, updated_at = ${nowIso}
          WHERE id = ${id}
        `
      )
      if (statements.length > 0) {
        yield* sql.batch(statements)
      }
      const rows = yield* sql<EventTypeRow>`
        SELECT * FROM event_types
        ORDER BY sort_order ASC, created_at ASC
      `
      return rows.map(mapEventType)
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
