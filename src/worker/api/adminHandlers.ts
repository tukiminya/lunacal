import { Effect } from "effect"
import { HttpApiBuilder } from "effect/http-api"
import { AdminIdentity, LunaCalApi } from "../../shared/api.ts"
import { BadRequestError, ConflictError, NotFoundError } from "../../shared/errors.ts"
import {
  dbApproveBooking,
  dbCancelBooking,
  dbCountEventTypesForSchedule,
  dbCreateAvailabilitySchedule,
  dbDeleteAvailabilitySchedule,
  dbDeleteDateOverride,
  dbDeleteGoogleAccount,
  dbGetAvailabilityScheduleById,
  dbGetBookingById,
  dbGetHostSettings,
  dbListAvailabilitySchedules,
  dbListBookings,
  dbListDateOverrides,
  dbListEventTypes,
  dbListGoogleAccounts,
  dbReplaceScheduleRules,
  dbRequestRescheduleBooking,
  dbUpdateAvailabilitySchedule,
  dbUpdateGoogleAccountSettings,
  dbUpdateGoogleCalendar,
  dbUpdateHostAvatarKey,
  dbUpdateHostSettings,
  dbUpsertDateOverride
} from "../db/repository.ts"
import { isValidTimezone, parseHm, parseYmd } from "../domain/timezone.ts"
import { WorkerEnv } from "../env.ts"
import {
  createGoogleEventForBooking,
  deleteGoogleEventForBooking,
  isGoogleOAuthConfigured,
  resolveGoogleRedirectUri,
  startGoogleOAuth,
  syncGoogleAccountCalendars
} from "../google/calendar.ts"
import {
  handleCreateEventType,
  handleDeleteEventType,
  handleReorderEventTypes,
  handleUpdateEventType
} from "./adminEventTypeHandlers.ts"
import { DEFAULT_WEEKDAY_RULES, validateAvailabilityRules } from "./adminValidation.ts"

export const AdminHandlersLive = HttpApiBuilder.group(LunaCalApi, "admin", (handlers) =>
  handlers
    .handle("getMe", () =>
      Effect.gen(function* () {
        return yield* AdminIdentity
      })
    )
    .handle("getSettings", () => dbGetHostSettings())
    .handle("updateSettings", ({ payload }) =>
      Effect.gen(function* () {
        const name = payload.name.trim()
        const bio = payload.bio.trim()
        const timezone = payload.timezone.trim()

        if (!name || name.length > 100) {
          return yield* new BadRequestError({
            message: "表示名を1〜100文字で入力してください。"
          })
        }
        if (bio.length > 1000) {
          return yield* new BadRequestError({
            message: "自己紹介は1000文字以内で入力してください。"
          })
        }
        if (!isValidTimezone(timezone)) {
          return yield* new BadRequestError({
            message: "無効なタイムゾーンが指定されました。"
          })
        }

        return yield* dbUpdateHostSettings({ name, bio, timezone })
      })
    )
    .handle("deleteAvatar", () =>
      Effect.gen(function* () {
        const workerEnv = yield* WorkerEnv
        const env = workerEnv.get()
        const { previousAvatarKey, settings } = yield* dbUpdateHostAvatarKey("")
        if (previousAvatarKey && env.AVATARS_BUCKET) {
          yield* Effect.tryPromise({
            try: () => env.AVATARS_BUCKET.delete(previousAvatarKey),
            catch: () => undefined
          }).pipe(Effect.ignore)
        }
        return settings
      })
    )
    .handle("listEventTypes", () => dbListEventTypes())
    .handle("createEventType", ({ payload }) => handleCreateEventType(payload))
    .handle("reorderEventTypes", ({ payload }) => handleReorderEventTypes(payload))
    .handle("updateEventType", ({ params, payload }) => handleUpdateEventType(params.id, payload))
    .handle("deleteEventType", ({ params }) => handleDeleteEventType(params.id))
    .handle("getAvailability", () =>
      Effect.gen(function* () {
        const [host, schedules, overrides] = yield* Effect.all([
          dbGetHostSettings(),
          dbListAvailabilitySchedules(),
          dbListDateOverrides()
        ])
        return { timezone: host.timezone, schedules, overrides }
      })
    )
    .handle("createAvailabilitySchedule", ({ payload }) =>
      Effect.gen(function* () {
        const name = payload.name.trim()
        if (!name || name.length > 80) {
          return yield* new BadRequestError({
            message: "スケジュール名を1〜80文字で入力してください。"
          })
        }
        const rules = payload.rules ?? DEFAULT_WEEKDAY_RULES
        const rulesErr = validateAvailabilityRules(rules)
        if (rulesErr) {
          return yield* new BadRequestError({ message: rulesErr })
        }
        return yield* dbCreateAvailabilitySchedule({
          name,
          isDefault: Boolean(payload.isDefault),
          rules
        })
      })
    )
    .handle("updateAvailabilitySchedule", ({ params, payload }) =>
      Effect.gen(function* () {
        const existing = yield* dbGetAvailabilityScheduleById(params.id)
        if (!existing) {
          return yield* new NotFoundError({
            message: "指定された受付時間スケジュールが見つかりません。"
          })
        }
        let nextName: string | undefined
        if (payload.name !== undefined) {
          const trimmed = payload.name.trim()
          if (!trimmed || trimmed.length > 80) {
            return yield* new BadRequestError({
              message: "スケジュール名を1〜80文字で入力してください。"
            })
          }
          nextName = trimmed
        }
        const updated = yield* dbUpdateAvailabilitySchedule(params.id, {
          name: nextName,
          isDefault: payload.isDefault
        })
        if (!updated) {
          return yield* new NotFoundError({
            message: "指定された受付時間スケジュールが見つかりません。"
          })
        }
        return updated
      })
    )
    .handle("deleteAvailabilitySchedule", ({ params }) =>
      Effect.gen(function* () {
        const existing = yield* dbGetAvailabilityScheduleById(params.id)
        if (!existing) {
          return yield* new NotFoundError({
            message: "指定された受付時間スケジュールが見つかりません。"
          })
        }
        if (existing.isDefault) {
          return yield* new ConflictError({
            message:
              "デフォルトの受付時間スケジュールは削除できません。別のスケジュールをデフォルトに設定してから削除してください。"
          })
        }
        const usedCount = yield* dbCountEventTypesForSchedule(params.id)
        if (usedCount > 0) {
          return yield* new ConflictError({
            message: `この受付時間スケジュールは ${usedCount} 件の予約メニューで使用されているため削除できません。`
          })
        }
        yield* dbDeleteAvailabilitySchedule(params.id)
        return { deleted: true }
      })
    )
    .handle("replaceScheduleRules", ({ params, payload }) =>
      Effect.gen(function* () {
        const rulesErr = validateAvailabilityRules(payload.rules)
        if (rulesErr) {
          return yield* new BadRequestError({ message: rulesErr })
        }
        const updated = yield* dbReplaceScheduleRules(params.id, payload.rules)
        if (!updated) {
          return yield* new NotFoundError({
            message: "指定された受付時間スケジュールが見つかりません。"
          })
        }
        return updated
      })
    )
    .handle("upsertDateOverride", ({ payload }) =>
      Effect.gen(function* () {
        if (!parseYmd(payload.date)) {
          return yield* new BadRequestError({
            message: "日付は YYYY-MM-DD 形式で指定してください。"
          })
        }
        if (!payload.isUnavailable) {
          if (!payload.startTime || !payload.endTime) {
            return yield* new BadRequestError({
              message: "特別受付時間を設定する場合は開始時刻と終了時刻を指定してください。"
            })
          }
          const s = parseHm(payload.startTime)
          const e = parseHm(payload.endTime)
          if (s === null || e === null || e <= s) {
            return yield* new BadRequestError({
              message: "開始時刻は終了時刻より前にしてください。"
            })
          }
        }
        return yield* dbUpsertDateOverride({
          date: payload.date,
          isUnavailable: payload.isUnavailable,
          startTime: payload.isUnavailable ? null : payload.startTime,
          endTime: payload.isUnavailable ? null : payload.endTime,
          reason: payload.reason.trim()
        })
      })
    )
    .handle("deleteDateOverride", ({ params }) =>
      Effect.gen(function* () {
        const deleted = yield* dbDeleteDateOverride(params.id)
        if (!deleted) {
          return yield* new NotFoundError({
            message: "指定された日程例外が見つかりません。"
          })
        }
        return { deleted: true }
      })
    )
    .handle("listBookings", ({ query }) =>
      Effect.gen(function* () {
        const host = yield* dbGetHostSettings()
        return yield* dbListBookings(query.filter ?? "upcoming", host)
      })
    )
    .handle("cancelBooking", ({ params, payload }) =>
      Effect.gen(function* () {
        const reason = payload.reason.trim()
        if (reason.length > 500) {
          return yield* new BadRequestError({
            message: "キャンセル理由は500文字以内で入力してください。"
          })
        }
        const host = yield* dbGetHostSettings()
        const existing = yield* dbGetBookingById(params.id, host)
        if (!existing) {
          return yield* new NotFoundError({ message: "指定された予約が見つかりません。" })
        }
        if (existing.status === "cancelled") {
          return yield* new ConflictError({ message: "この予約はすでにキャンセルされています。" })
        }
        const updated = yield* dbCancelBooking({
          id: existing.id,
          reason,
          cancelledBy: "host",
          host
        })
        if (!updated) {
          return yield* new NotFoundError({ message: "指定された予約が見つかりません。" })
        }
        yield* deleteGoogleEventForBooking(existing.id)
        return updated
      })
    )
    .handle("approveBooking", ({ params, request }) =>
      Effect.gen(function* () {
        const host = yield* dbGetHostSettings()
        const existing = yield* dbGetBookingById(params.id, host)
        if (!existing) {
          return yield* new NotFoundError({ message: "指定された予約が見つかりません。" })
        }
        if (existing.status !== "pending") {
          return yield* new ConflictError({ message: "承認待ちの予約のみ承認できます。" })
        }
        const approved = yield* dbApproveBooking(existing.id, host)
        if (!approved) {
          return yield* new NotFoundError({ message: "指定された予約が見つかりません。" })
        }
        const origin = new URL(request.originalUrl).origin
        const meetUrl = yield* createGoogleEventForBooking(
          approved,
          `${origin}/bookings/${approved.uid}`
        )
        return meetUrl ? { ...approved, eventLocation: meetUrl } : approved
      })
    )
    .handle("requestRescheduleBooking", ({ params, payload }) =>
      Effect.gen(function* () {
        const reason = payload.reason.trim()
        if (reason.length > 500) {
          return yield* new BadRequestError({
            message: "リスケ依頼メッセージは500文字以内で入力してください。"
          })
        }
        const host = yield* dbGetHostSettings()
        const existing = yield* dbGetBookingById(params.id, host)
        if (!existing) {
          return yield* new NotFoundError({ message: "指定された予約が見つかりません。" })
        }
        if (existing.status !== "pending" && existing.status !== "confirmed") {
          return yield* new ConflictError({
            message: "承認待ちまたは確定済みの予約のみリスケを依頼できます。"
          })
        }
        yield* deleteGoogleEventForBooking(existing.id)
        const updated = yield* dbRequestRescheduleBooking({
          id: existing.id,
          reason,
          host
        })
        if (!updated) {
          return yield* new NotFoundError({ message: "指定された予約が見つかりません。" })
        }
        return updated
      })
    )
    .handle("listGoogleAccounts", ({ request }) =>
      Effect.gen(function* () {
        const workerEnv = yield* WorkerEnv
        const env = workerEnv.get()
        const accounts = yield* dbListGoogleAccounts()
        return {
          configured: isGoogleOAuthConfigured(env),
          redirectUriHint: resolveGoogleRedirectUri(request.originalUrl, env),
          accounts
        }
      })
    )
    .handle("createGoogleAuthUrl", ({ request }) =>
      Effect.gen(function* () {
        const admin = yield* AdminIdentity
        return yield* startGoogleOAuth(request.originalUrl, admin.email)
      })
    )
    .handle("syncGoogleAccount", ({ params }) => syncGoogleAccountCalendars(params.id))
    .handle("updateGoogleAccount", ({ params, payload }) =>
      Effect.gen(function* () {
        const updated = yield* dbUpdateGoogleAccountSettings(params.id, payload)
        if (!updated) {
          return yield* new NotFoundError({
            message: "指定された Google アカウントが見つかりません。"
          })
        }
        return updated
      })
    )
    .handle("disconnectGoogleAccount", ({ params }) =>
      Effect.gen(function* () {
        const deleted = yield* dbDeleteGoogleAccount(params.id)
        if (!deleted) {
          return yield* new NotFoundError({
            message: "指定された Google アカウントが見つかりません。"
          })
        }
        return { deleted: true }
      })
    )
    .handle("updateGoogleCalendar", ({ params, payload }) =>
      Effect.gen(function* () {
        const updated = yield* dbUpdateGoogleCalendar(params.id, payload.checkConflicts)
        if (!updated) {
          return yield* new NotFoundError({
            message: "指定されたカレンダーが見つかりません。"
          })
        }
        return updated
      })
    )
)
