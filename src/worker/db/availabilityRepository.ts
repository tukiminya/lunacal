import { Effect } from "effect"
import type * as Statement from "effect/sql/Statement"
import type { InternalError } from "../../shared/errors.ts"
import type {
  AvailabilityRule,
  AvailabilityRuleInput,
  AvailabilityScheduleItem,
  DateOverride,
  UpsertDateOverridePayload
} from "../../shared/schemas.ts"
import type { WorkerEnv } from "../env.ts"
import { generateId, withSql } from "./client.ts"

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
      const nextDefault =
        patch.isDefault !== undefined ? patch.isDefault : existing.is_default === 1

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
