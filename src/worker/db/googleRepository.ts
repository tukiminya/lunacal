import { Effect } from "effect"
import type * as Statement from "effect/sql/Statement"
import type { InternalError } from "../../shared/errors.ts"
import type {
  GoogleCalendarAccount,
  GoogleCalendarItem,
  UpdateGoogleAccountPayload
} from "../../shared/schemas.ts"
import type { WorkerEnv } from "../env.ts"
import { generateId, withSql } from "./client.ts"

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
