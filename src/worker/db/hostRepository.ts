import { Effect } from "effect"
import type { InternalError } from "../../shared/errors.ts"
import type { HostSettings, UpdateHostSettingsPayload } from "../../shared/schemas.ts"
import { avatarKeyToPublicUrl } from "../avatar.ts"
import type { WorkerEnv } from "../env.ts"
import { withSql } from "./client.ts"

interface HostSettingsRow {
  readonly id: number
  readonly name: string
  readonly bio: string
  readonly timezone: string
  readonly avatar_key: string
  readonly updated_at: string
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
