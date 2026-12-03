import { Effect } from "effect"
import { HttpApiBuilder } from "effect/http-api"
import { LunaCalApi } from "../../shared/api.ts"
import { BadRequestError, ConflictError, NotFoundError } from "../../shared/errors.ts"
import { recommendSlotsWithAi } from "../ai/recommendSlots.ts"
import { getPublicTurnstileSiteKey, verifyTurnstileToken } from "../auth/turnstile.ts"
import {
  dbCancelBooking,
  dbCreateBookingAtomic,
  dbGetBookingByUid,
  dbGetEventTypeById,
  dbGetEventTypeBySlug,
  dbGetHostSettings,
  dbListAvailabilityRulesForSchedule,
  dbListConfirmedBookingIntervals,
  dbListDateOverrides,
  dbListEventTypes,
  dbRescheduleBookingAtomic
} from "../db/repository.ts"
import {
  computeAvailableDatesForAttendeeMonth,
  computeSlotsForAttendeeDate,
  isExactSlotBookable
} from "../domain/slots.ts"
import { isValidTimezone } from "../domain/timezone.ts"
import { WorkerEnv } from "../env.ts"
import {
  createGoogleEventForBooking,
  deleteGoogleEventForBooking,
  fetchAllGoogleBusyIntervalsWithStatus
} from "../google/calendar.ts"
import {
  computeDayUtcRange,
  computeMonthUtcRange,
  DAY_MS,
  fetchCombinedBusyIntervals,
  loadSlotContextForSlug,
  MINUTE_MS,
  parseDateOrFail,
  parseMonthOrFail
} from "./publicSlotHelpers.ts"

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const PublicHandlersLive = HttpApiBuilder.group(LunaCalApi, "public", (handlers) =>
  handlers
    .handle("getProfile", () =>
      Effect.gen(function* () {
        const [host, eventTypes] = yield* Effect.all([
          dbGetHostSettings(),
          dbListEventTypes({ activeOnly: true })
        ])
        return {
          host: {
            name: host.name,
            bio: host.bio,
            timezone: host.timezone,
            avatarUrl: host.avatarUrl
          },
          eventTypes
        }
      })
    )
    .handle("getEventType", ({ params }) =>
      Effect.gen(function* () {
        const workerEnv = yield* WorkerEnv
        const [host, eventType] = yield* Effect.all([
          dbGetHostSettings(),
          dbGetEventTypeBySlug(params.slug, { activeOnly: true })
        ])
        if (!eventType) {
          return yield* new NotFoundError({
            message: "指定された予約メニューが見つかりません。"
          })
        }
        return {
          host: {
            name: host.name,
            bio: host.bio,
            timezone: host.timezone,
            avatarUrl: host.avatarUrl
          },
          eventType,
          turnstileSiteKey: getPublicTurnstileSiteKey(workerEnv.get())
        }
      })
    )
    .handle("getAvailableDates", ({ params, query }) =>
      Effect.gen(function* () {
        const parsedMonth = yield* parseMonthOrFail(query.month)
        const ctx = yield* loadSlotContextForSlug({
          slug: params.slug,
          timezone: query.timezone,
          rawDuration: query.duration
        })

        const { rangeStart, rangeEnd } = computeMonthUtcRange(parsedMonth, query.timezone)
        const existingBookings = yield* fetchCombinedBusyIntervals(rangeStart, rangeEnd)

        const availableDates = computeAvailableDatesForAttendeeMonth(
          {
            eventType: ctx.effectiveEventType,
            hostTimezone: ctx.host.timezone,
            rules: ctx.rules,
            overrides: ctx.overrides,
            existingBookings,
            now: new Date()
          },
          query.month,
          query.timezone
        )

        return {
          month: query.month,
          timezone: query.timezone,
          hostTimezone: ctx.host.timezone,
          availableDates
        }
      })
    )
    .handle("getSlots", ({ params, query }) =>
      Effect.gen(function* () {
        const parsedDate = yield* parseDateOrFail(query.date)
        const ctx = yield* loadSlotContextForSlug({
          slug: params.slug,
          timezone: query.timezone,
          rawDuration: query.duration
        })

        const { rangeStart, rangeEnd } = computeDayUtcRange(query.date, parsedDate, query.timezone)
        const existingBookings = yield* fetchCombinedBusyIntervals(rangeStart, rangeEnd)

        const slots = computeSlotsForAttendeeDate(
          {
            eventType: ctx.effectiveEventType,
            hostTimezone: ctx.host.timezone,
            rules: ctx.rules,
            overrides: ctx.overrides,
            existingBookings,
            now: new Date()
          },
          query.date,
          query.timezone
        )

        return {
          date: query.date,
          timezone: query.timezone,
          hostTimezone: ctx.host.timezone,
          slots
        }
      })
    )
    .handle("getRecommendedSlots", ({ params, query }) =>
      Effect.gen(function* () {
        const parsedDate = yield* parseDateOrFail(query.date)
        const workerEnv = yield* WorkerEnv
        const env = workerEnv.get()
        if (!env.AI) {
          return { enabled: false, recommendations: [] }
        }

        const ctx = yield* loadSlotContextForSlug({
          slug: params.slug,
          timezone: query.timezone,
          rawDuration: query.duration
        })

        const { rangeStart, rangeEnd } = computeDayUtcRange(query.date, parsedDate, query.timezone)
        const googleStatus = yield* fetchAllGoogleBusyIntervalsWithStatus(
          rangeStart.toISOString(),
          rangeEnd.toISOString()
        )
        if (!googleStatus.connected || googleStatus.busy.length === 0) {
          return { enabled: false, recommendations: [] }
        }

        const d1Bookings = yield* dbListConfirmedBookingIntervals(
          rangeStart.toISOString(),
          rangeEnd.toISOString()
        )
        const now = new Date()

        const unblockedSlots = computeSlotsForAttendeeDate(
          {
            eventType: ctx.effectiveEventType,
            hostTimezone: ctx.host.timezone,
            rules: ctx.rules,
            overrides: ctx.overrides,
            existingBookings: [],
            now
          },
          query.date,
          query.timezone
        )

        const availableSlots = computeSlotsForAttendeeDate(
          {
            eventType: ctx.effectiveEventType,
            hostTimezone: ctx.host.timezone,
            rules: ctx.rules,
            overrides: ctx.overrides,
            existingBookings: [...d1Bookings, ...googleStatus.busy],
            now
          },
          query.date,
          query.timezone
        )

        return yield* Effect.promise(() =>
          recommendSlotsWithAi({
            ai: env.AI,
            googleCalendarConnected: googleStatus.connected,
            googleBusyIntervals: googleStatus.busy,
            unblockedSlots,
            availableSlots,
            hostTimezone: ctx.host.timezone,
            durationMinutes: ctx.durationMinutes
          })
        )
      })
    )
    .handle("createBooking", ({ payload, request }) =>
      Effect.gen(function* () {
        const workerEnv = yield* WorkerEnv
        yield* verifyTurnstileToken({
          env: workerEnv.get(),
          token: payload.turnstileToken,
          remoteIp: request.headers["cf-connecting-ip"]
        })

        const attendeeName = payload.attendeeName.trim()
        const attendeeEmail = payload.attendeeEmail.trim()
        const notes = payload.notes.trim()

        if (!attendeeName || attendeeName.length > 120) {
          return yield* new BadRequestError({
            message: "お名前を1〜120文字で入力してください。"
          })
        }
        if (!EMAIL_REGEX.test(attendeeEmail) || attendeeEmail.length > 254) {
          return yield* new BadRequestError({
            message: "有効なメールアドレスを入力してください。"
          })
        }
        if (notes.length > 2000) {
          return yield* new BadRequestError({
            message: "メモは2000文字以内で入力してください。"
          })
        }

        const startDate = new Date(payload.startAt)
        if (Number.isNaN(startDate.getTime())) {
          return yield* new BadRequestError({
            message: "開始日時の形式が正しくありません。"
          })
        }

        const ctx = yield* loadSlotContextForSlug({
          slug: payload.eventTypeSlug,
          timezone: payload.attendeeTimezone,
          rawDuration: payload.durationMinutes
        })

        const rangeStart = new Date(startDate.getTime() - DAY_MS)
        const rangeEnd = new Date(startDate.getTime() + DAY_MS)
        const existingBookings = yield* fetchCombinedBusyIntervals(rangeStart, rangeEnd)

        const bookable = isExactSlotBookable(
          {
            eventType: ctx.effectiveEventType,
            hostTimezone: ctx.host.timezone,
            rules: ctx.rules,
            overrides: ctx.overrides,
            existingBookings,
            now: new Date()
          },
          startDate
        )

        if (!bookable) {
          return yield* new ConflictError({
            message:
              "選択された時間枠はすでに予約されているか、受付対象外です。別の時間枠をお選びください。"
          })
        }

        const startMs = startDate.getTime()
        const endMs = startMs + ctx.durationMinutes * MINUTE_MS
        const blockedStartMs = startMs - ctx.eventType.bufferBeforeMinutes * MINUTE_MS
        const blockedEndMs = endMs + ctx.eventType.bufferAfterMinutes * MINUTE_MS
        const initialStatus = ctx.eventType.requiresApproval ? "pending" : "confirmed"

        const created = yield* dbCreateBookingAtomic({
          eventType: ctx.eventType,
          durationMinutes: ctx.durationMinutes,
          host: ctx.host,
          attendeeName,
          attendeeEmail,
          attendeeTimezone: payload.attendeeTimezone,
          notes,
          startAt: new Date(startMs).toISOString(),
          endAt: new Date(endMs).toISOString(),
          blockedStartAt: new Date(blockedStartMs).toISOString(),
          blockedEndAt: new Date(blockedEndMs).toISOString(),
          status: initialStatus
        })

        if (!created) {
          return yield* new ConflictError({
            message: "直前に他の予約が入ったため確定できませんでした。別の時間枠をお選びください。"
          })
        }

        if (initialStatus === "confirmed") {
          const origin = new URL(request.originalUrl).origin
          const meetUrl = yield* createGoogleEventForBooking(
            created,
            `${origin}/bookings/${created.uid}`
          )
          return meetUrl ? { ...created, eventLocation: meetUrl } : created
        }

        return created
      })
    )
    .handle("getBooking", ({ params }) =>
      Effect.gen(function* () {
        const host = yield* dbGetHostSettings()
        const booking = yield* dbGetBookingByUid(params.uid, host)
        if (!booking) {
          return yield* new NotFoundError({
            message: "指定された予約が見つかりません。"
          })
        }
        return booking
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
        const existing = yield* dbGetBookingByUid(params.uid, host)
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
          cancelledBy: "attendee",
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
    .handle("rescheduleBooking", ({ params, payload, request }) =>
      Effect.gen(function* () {
        if (!isValidTimezone(payload.attendeeTimezone)) {
          return yield* new BadRequestError({
            message: "無効なタイムゾーンが指定されました。"
          })
        }

        const startDate = new Date(payload.startAt)
        if (Number.isNaN(startDate.getTime())) {
          return yield* new BadRequestError({
            message: "開始日時の形式が正しくありません。"
          })
        }

        const host = yield* dbGetHostSettings()
        const existing = yield* dbGetBookingByUid(params.uid, host)
        if (!existing) {
          return yield* new NotFoundError({
            message: "指定された予約が見つかりません。"
          })
        }
        if (existing.status !== "reschedule_requested") {
          return yield* new ConflictError({
            message: "この予約は現在日程変更を受け付けていません。"
          })
        }

        const [eventType, overrides] = yield* Effect.all([
          dbGetEventTypeById(existing.eventTypeId),
          dbListDateOverrides()
        ])
        if (!eventType) {
          return yield* new NotFoundError({
            message: "対象の予約メニューが見つかりません。"
          })
        }

        const rules = yield* dbListAvailabilityRulesForSchedule(eventType.availabilityScheduleId)
        const rangeStart = new Date(startDate.getTime() - DAY_MS)
        const rangeEnd = new Date(startDate.getTime() + DAY_MS)
        const existingBookings = yield* fetchCombinedBusyIntervals(rangeStart, rangeEnd)

        const bookedDuration = existing.eventDurationMinutes
        const bookable = isExactSlotBookable(
          {
            eventType: { ...eventType, durationMinutes: bookedDuration },
            hostTimezone: host.timezone,
            rules,
            overrides,
            existingBookings,
            now: new Date()
          },
          startDate
        )

        if (!bookable) {
          return yield* new ConflictError({
            message:
              "選択された時間枠はすでに予約されているか、受付対象外です。別の時間枠をお選びください。"
          })
        }

        const startMs = startDate.getTime()
        const endMs = startMs + bookedDuration * MINUTE_MS
        const blockedStartMs = startMs - eventType.bufferBeforeMinutes * MINUTE_MS
        const blockedEndMs = endMs + eventType.bufferAfterMinutes * MINUTE_MS
        const nextStatus = eventType.requiresApproval ? "pending" : "confirmed"

        const updated = yield* dbRescheduleBookingAtomic({
          id: existing.id,
          host,
          attendeeTimezone: payload.attendeeTimezone,
          startAt: new Date(startMs).toISOString(),
          endAt: new Date(endMs).toISOString(),
          blockedStartAt: new Date(blockedStartMs).toISOString(),
          blockedEndAt: new Date(blockedEndMs).toISOString(),
          nextStatus
        })

        if (!updated) {
          return yield* new ConflictError({
            message: "直前に他の予約が入ったため日程変更できませんでした。別の時間枠をお選びください。"
          })
        }

        if (nextStatus === "confirmed") {
          const origin = new URL(request.originalUrl).origin
          const meetUrl = yield* createGoogleEventForBooking(
            updated,
            `${origin}/bookings/${updated.uid}`
          )
          return meetUrl ? { ...updated, eventLocation: meetUrl } : updated
        }

        return updated
      })
    )
)
