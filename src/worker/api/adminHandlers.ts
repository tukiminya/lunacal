import { Effect } from "effect"
import { HttpApiBuilder } from "effect/http-api"
import { AdminIdentity, LunaCalApi } from "../../shared/api.ts"
import { normalizeDurationOptions } from "../../shared/duration.ts"
import { BadRequestError, ConflictError, NotFoundError } from "../../shared/errors.ts"
import { parseHttpUrl } from "../../shared/location.ts"
import type { LocationType } from "../../shared/schemas.ts"
import {
  dbApproveBooking,
  dbCancelBooking,
  dbCountBookingsForEventType,
  dbCountEventTypesForSchedule,
  dbCreateAvailabilitySchedule,
  dbCreateEventType,
  dbDeleteAvailabilitySchedule,
  dbDeleteDateOverride,
  dbDeleteEventType,
  dbDeleteGoogleAccount,
  dbGetAvailabilityScheduleById,
  dbGetBookingById,
  dbGetDefaultAvailabilityScheduleId,
  dbGetEventTypeById,
  dbGetEventTypeBySlug,
  dbGetHostSettings,
  dbListAvailabilitySchedules,
  dbListBookings,
  dbListDateOverrides,
  dbListEventTypes,
  dbListGoogleAccounts,
  dbReplaceScheduleRules,
  dbRequestRescheduleBooking,
  dbUpdateAvailabilitySchedule,
  dbUpdateEventType,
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

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const COLOR_REGEX = /^#[0-9a-fA-F]{6}$/

function normalizeAndValidateLocation(
  locationType: LocationType,
  rawLocation: string
): { readonly ok: true; readonly location: string } | { readonly ok: false; readonly message: string } {
  const trimmed = rawLocation.trim()
  if (locationType === "google_meet") {
    return { ok: true, location: "" }
  }
  if (locationType === "url") {
    const parsed = parseHttpUrl(trimmed)
    if (!parsed || trimmed.length > 1000) {
      return {
        ok: false,
        message: "会議 URL は有効な http:// または https:// URL を入力してください。"
      }
    }
    return { ok: true, location: parsed.toString() }
  }
  if (trimmed.length > 500) {
    return { ok: false, message: "場所は500文字以内で入力してください。" }
  }
  return { ok: true, location: trimmed }
}

function validateEventTypeNumbers(input: {
  readonly durationMinutes: number
  readonly slotIntervalMinutes: number
  readonly bufferBeforeMinutes: number
  readonly bufferAfterMinutes: number
  readonly minNoticeMinutes: number
  readonly maxDaysAhead: number
}): string | null {
  if (!Number.isInteger(input.durationMinutes) || input.durationMinutes < 5 || input.durationMinutes > 480) {
    return "所要時間は5〜480分の整数で指定してください。"
  }
  if (
    !Number.isInteger(input.slotIntervalMinutes) ||
    input.slotIntervalMinutes < 5 ||
    input.slotIntervalMinutes > 240
  ) {
    return "開始間隔は5〜240分の整数で指定してください。"
  }
  if (
    !Number.isInteger(input.bufferBeforeMinutes) ||
    input.bufferBeforeMinutes < 0 ||
    input.bufferBeforeMinutes > 240
  ) {
    return "前バッファは0〜240分の整数で指定してください。"
  }
  if (
    !Number.isInteger(input.bufferAfterMinutes) ||
    input.bufferAfterMinutes < 0 ||
    input.bufferAfterMinutes > 240
  ) {
    return "後バッファは0〜240分の整数で指定してください。"
  }
  if (
    !Number.isInteger(input.minNoticeMinutes) ||
    input.minNoticeMinutes < 0 ||
    input.minNoticeMinutes > 43200
  ) {
    return "最短受付時間は0〜43200分の整数で指定してください。"
  }
  if (!Number.isInteger(input.maxDaysAhead) || input.maxDaysAhead < 1 || input.maxDaysAhead > 365) {
    return "受付期間は1〜365日の整数で指定してください。"
  }
  return null
}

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

        return yield* dbUpdateHostSettings({
          name,
          bio,
          timezone
        })
      })
    )
    .handle("deleteAvatar", () =>
      Effect.gen(function* () {
        const workerEnv = yield* WorkerEnv
        const env = workerEnv.get()
        const { previousAvatarKey, settings } = yield* dbUpdateHostAvatarKey("")
        if (previousAvatarKey && env.AVATARS_BUCKET) {
          yield* Effect.tryPromise({
            try: () => env.AVATARS_BUCKET!.delete(previousAvatarKey),
            catch: () => undefined
          }).pipe(Effect.ignore)
        }
        return settings
      })
    )
    .handle("listEventTypes", () => dbListEventTypes())
    .handle("createEventType", ({ payload }) =>
      Effect.gen(function* () {
        const slug = payload.slug.trim().toLowerCase()
        const title = payload.title.trim()
        const description = payload.description.trim()
        const locationType = payload.locationType
        const color = payload.color.trim() || "#18181b"

        if (!SLUG_REGEX.test(slug) || slug.length > 80) {
          return yield* new BadRequestError({
            message: "URLスラッグは半角英小文字・数字・ハイフンのみで入力してください。"
          })
        }
        if (!title || title.length > 120) {
          return yield* new BadRequestError({
            message: "タイトルを1〜120文字で入力してください。"
          })
        }
        if (!COLOR_REGEX.test(color)) {
          return yield* new BadRequestError({
            message: "カラーは #RRGGBB 形式で指定してください。"
          })
        }

        const locResult = normalizeAndValidateLocation(locationType, payload.location)
        if (!locResult.ok) {
          return yield* new BadRequestError({ message: locResult.message })
        }

        const numError = validateEventTypeNumbers(payload)
        if (numError) {
          return yield* new BadRequestError({ message: numError })
        }

        const durationOptRes = normalizeDurationOptions(payload.durationOptions)
        if (!durationOptRes.ok) {
          return yield* new BadRequestError({ message: durationOptRes.message })
        }
        if (
          durationOptRes.options.length >= 2 &&
          !durationOptRes.options.includes(payload.durationMinutes)
        ) {
          return yield* new BadRequestError({
            message: "デフォルト所要時間は選択可能な所要時間リストに含めてください。"
          })
        }

        const existing = yield* dbGetEventTypeBySlug(slug)
        if (existing) {
          return yield* new ConflictError({
            message: `スラッグ "${slug}" はすでに使用されています。`
          })
        }

        const scheduleId = payload.availabilityScheduleId?.trim()
          ? payload.availabilityScheduleId.trim()
          : yield* dbGetDefaultAvailabilityScheduleId()
        const schedule = yield* dbGetAvailabilityScheduleById(scheduleId)
        if (!schedule) {
          return yield* new BadRequestError({
            message: "指定された受付時間スケジュールが見つかりません。"
          })
        }

        return yield* dbCreateEventType({
          slug,
          title,
          description,
          durationMinutes: payload.durationMinutes,
          durationOptions: durationOptRes.options,
          slotIntervalMinutes: payload.slotIntervalMinutes,
          bufferBeforeMinutes: payload.bufferBeforeMinutes,
          bufferAfterMinutes: payload.bufferAfterMinutes,
          minNoticeMinutes: payload.minNoticeMinutes,
          maxDaysAhead: payload.maxDaysAhead,
          locationType,
          location: locResult.location,
          color,
          allowWeekends: payload.allowWeekends,
          requiresApproval: payload.requiresApproval,
          availabilityScheduleId: schedule.id,
          isActive: payload.isActive
        })
      })
    )
    .handle("updateEventType", ({ params, payload }) =>
      Effect.gen(function* () {
        const existing = yield* dbGetEventTypeById(params.id)
        if (!existing) {
          return yield* new NotFoundError({
            message: "指定された予約メニューが見つかりません。"
          })
        }

        const nextSlug = payload.slug !== undefined ? payload.slug.trim().toLowerCase() : existing.slug
        const nextTitle = payload.title !== undefined ? payload.title.trim() : existing.title
        const nextColor = payload.color !== undefined ? payload.color.trim() : existing.color
        const nextLocationType = payload.locationType ?? existing.locationType
        const rawLocation = payload.location !== undefined ? payload.location : existing.location

        if (!SLUG_REGEX.test(nextSlug) || nextSlug.length > 80) {
          return yield* new BadRequestError({
            message: "URLスラッグは半角英小文字・数字・ハイフンのみで入力してください。"
          })
        }
        if (!nextTitle || nextTitle.length > 120) {
          return yield* new BadRequestError({
            message: "タイトルを1〜120文字で入力してください。"
          })
        }
        if (!COLOR_REGEX.test(nextColor)) {
          return yield* new BadRequestError({
            message: "カラーは #RRGGBB 形式で指定してください。"
          })
        }

        const locResult = normalizeAndValidateLocation(nextLocationType, rawLocation)
        if (!locResult.ok) {
          return yield* new BadRequestError({ message: locResult.message })
        }

        const mergedNumbers = {
          durationMinutes: payload.durationMinutes ?? existing.durationMinutes,
          slotIntervalMinutes: payload.slotIntervalMinutes ?? existing.slotIntervalMinutes,
          bufferBeforeMinutes: payload.bufferBeforeMinutes ?? existing.bufferBeforeMinutes,
          bufferAfterMinutes: payload.bufferAfterMinutes ?? existing.bufferAfterMinutes,
          minNoticeMinutes: payload.minNoticeMinutes ?? existing.minNoticeMinutes,
          maxDaysAhead: payload.maxDaysAhead ?? existing.maxDaysAhead
        }
        const numError = validateEventTypeNumbers(mergedNumbers)
        if (numError) {
          return yield* new BadRequestError({ message: numError })
        }

        const durationOptRes = normalizeDurationOptions(
          payload.durationOptions !== undefined ? payload.durationOptions : existing.durationOptions
        )
        if (!durationOptRes.ok) {
          return yield* new BadRequestError({ message: durationOptRes.message })
        }
        if (
          durationOptRes.options.length >= 2 &&
          !durationOptRes.options.includes(mergedNumbers.durationMinutes)
        ) {
          return yield* new BadRequestError({
            message: "デフォルト所要時間は選択可能な所要時間リストに含めてください。"
          })
        }

        if (nextSlug !== existing.slug) {
          const conflict = yield* dbGetEventTypeBySlug(nextSlug)
          if (conflict && conflict.id !== existing.id) {
            return yield* new ConflictError({
              message: `スラッグ "${nextSlug}" はすでに使用されています。`
            })
          }
        }

        let nextScheduleId = existing.availabilityScheduleId
        if (payload.availabilityScheduleId !== undefined) {
          const candidateId = payload.availabilityScheduleId.trim()
          const sched = yield* dbGetAvailabilityScheduleById(candidateId)
          if (!sched) {
            return yield* new BadRequestError({
              message: "指定された受付時間スケジュールが見つかりません。"
            })
          }
          nextScheduleId = sched.id
        }

        return yield* dbUpdateEventType(existing, {
          ...payload,
          slug: nextSlug,
          title: nextTitle,
          description: payload.description?.trim(),
          durationOptions: durationOptRes.options,
          locationType: nextLocationType,
          location: locResult.location,
          availabilityScheduleId: nextScheduleId,
          color: nextColor
        })
      })
    )
    .handle("deleteEventType", ({ params }) =>
      Effect.gen(function* () {
        const existing = yield* dbGetEventTypeById(params.id)
        if (!existing) {
          return yield* new NotFoundError({
            message: "指定された予約メニューが見つかりません。"
          })
        }
        const bookingCount = yield* dbCountBookingsForEventType(params.id)
        if (bookingCount > 0) {
          return yield* new ConflictError({
            message:
              "この予約メニューには過去の予約履歴があるため削除できません。受付を停止する場合は非公開に切り替えてください。"
          })
        }
        yield* dbDeleteEventType(params.id)
        return { deleted: true }
      })
    )
    .handle("getAvailability", () =>
      Effect.gen(function* () {
        const [host, schedules, overrides] = yield* Effect.all([
          dbGetHostSettings(),
          dbListAvailabilitySchedules(),
          dbListDateOverrides()
        ])
        return {
          timezone: host.timezone,
          schedules,
          overrides
        }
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
        const rules = payload.rules ?? [
          { dayOfWeek: 1, startTime: "09:00", endTime: "18:00" },
          { dayOfWeek: 2, startTime: "09:00", endTime: "18:00" },
          { dayOfWeek: 3, startTime: "09:00", endTime: "18:00" },
          { dayOfWeek: 4, startTime: "09:00", endTime: "18:00" },
          { dayOfWeek: 5, startTime: "09:00", endTime: "18:00" }
        ]
        for (const rule of rules) {
          if (!Number.isInteger(rule.dayOfWeek) || rule.dayOfWeek < 0 || rule.dayOfWeek > 6) {
            return yield* new BadRequestError({
              message: "曜日は0(日)〜6(土)の範囲で指定してください。"
            })
          }
          const startMin = parseHm(rule.startTime)
          const endMin = parseHm(rule.endTime)
          if (startMin === null || endMin === null || endMin <= startMin) {
            return yield* new BadRequestError({
              message: `時間帯 (${rule.startTime} - ${rule.endTime}) が不正です。開始時刻は終了時刻より前にしてください。`
            })
          }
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
            message: "デフォルトの受付時間スケジュールは削除できません。別のスケジュールをデフォルトに設定してから削除してください。"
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
        for (const rule of payload.rules) {
          if (!Number.isInteger(rule.dayOfWeek) || rule.dayOfWeek < 0 || rule.dayOfWeek > 6) {
            return yield* new BadRequestError({
              message: "曜日は0(日)〜6(土)の範囲で指定してください。"
            })
          }
          const startMin = parseHm(rule.startTime)
          const endMin = parseHm(rule.endTime)
          if (startMin === null || endMin === null || endMin <= startMin) {
            return yield* new BadRequestError({
              message: `時間帯 (${rule.startTime} - ${rule.endTime}) が不正です。開始時刻は終了時刻より前にしてください。`
            })
          }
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
        const filter = query.filter ?? "upcoming"
        return yield* dbListBookings(filter, host)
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
          return yield* new NotFoundError({
            message: "指定された予約が見つかりません。"
          })
        }
        if (existing.status === "cancelled") {
          return yield* new ConflictError({
            message: "この予約はすでにキャンセルされています。"
          })
        }
        const updated = yield* dbCancelBooking({
          id: existing.id,
          reason,
          cancelledBy: "host",
          host
        })
        if (!updated) {
          return yield* new NotFoundError({
            message: "指定された予約が見つかりません。"
          })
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
          return yield* new NotFoundError({
            message: "指定された予約が見つかりません。"
          })
        }
        if (existing.status !== "pending") {
          return yield* new ConflictError({
            message: "承認待ちの予約のみ承認できます。"
          })
        }
        const approved = yield* dbApproveBooking(existing.id, host)
        if (!approved) {
          return yield* new NotFoundError({
            message: "指定された予約が見つかりません。"
          })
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
          return yield* new NotFoundError({
            message: "指定された予約が見つかりません。"
          })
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
          return yield* new NotFoundError({
            message: "指定された予約が見つかりません。"
          })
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
