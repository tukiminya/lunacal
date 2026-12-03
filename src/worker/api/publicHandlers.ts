import { Effect } from "effect"
import { HttpApiBuilder } from "effect/http-api"
import { LunaCalApi } from "../../shared/api.ts"
import { resolveEffectiveDuration } from "../../shared/duration.ts"
import { BadRequestError, ConflictError, NotFoundError } from "../../shared/errors.ts"
import { recommendSlotsWithAi } from "../ai/recommendSlots.ts"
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
import {
  addDaysYmd,
  isValidTimezone,
  parseYm,
  parseYmd,
  zonedWallTimeToUtc
} from "../domain/timezone.ts"
import { WorkerEnv } from "../env.ts"
import {
  createGoogleEventForBooking,
  deleteGoogleEventForBooking,
  fetchAllGoogleBusyIntervals,
  fetchAllGoogleBusyIntervalsWithStatus
} from "../google/calendar.ts"

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MINUTE_MS = 60_000
const DAY_MS = 86_400_000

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
          eventType
        }
      })
    )
    .handle("getAvailableDates", ({ params, query }) =>
      Effect.gen(function* () {
        const parsedMonth = parseYm(query.month)
        if (!parsedMonth) {
          return yield* new BadRequestError({
            message: "month は YYYY-MM 形式で指定してください。"
          })
        }
        if (!isValidTimezone(query.timezone)) {
          return yield* new BadRequestError({
            message: "無効なタイムゾーンが指定されました。"
          })
        }

        const [host, eventType, overrides] = yield* Effect.all([
          dbGetHostSettings(),
          dbGetEventTypeBySlug(params.slug, { activeOnly: true }),
          dbListDateOverrides()
        ])

        if (!eventType) {
          return yield* new NotFoundError({
            message: "指定された予約メニューが見つかりません。"
          })
        }

        const rules = yield* dbListAvailabilityRulesForSchedule(eventType.availabilityScheduleId)

        const durationRes = resolveEffectiveDuration(eventType, query.duration)
        if (!durationRes.ok) {
          return yield* new BadRequestError({ message: durationRes.message })
        }
        const effectiveEventType = {
          ...eventType,
          durationMinutes: durationRes.durationMinutes
        }

        const nextYear = parsedMonth.month === 12 ? parsedMonth.year + 1 : parsedMonth.year
        const nextMonth = parsedMonth.month === 12 ? 1 : parsedMonth.month + 1
        const rangeStart = new Date(
          zonedWallTimeToUtc(parsedMonth.year, parsedMonth.month, 1, 0, 0, query.timezone).getTime() -
            2 * DAY_MS
        )
        const rangeEnd = new Date(
          zonedWallTimeToUtc(nextYear, nextMonth, 1, 0, 0, query.timezone).getTime() + 2 * DAY_MS
        )

        const [d1Bookings, googleBusy] = yield* Effect.all([
          dbListConfirmedBookingIntervals(rangeStart.toISOString(), rangeEnd.toISOString()),
          fetchAllGoogleBusyIntervals(rangeStart.toISOString(), rangeEnd.toISOString())
        ])
        const existingBookings = [...d1Bookings, ...googleBusy]

        const availableDates = computeAvailableDatesForAttendeeMonth(
          {
            eventType: effectiveEventType,
            hostTimezone: host.timezone,
            rules,
            overrides,
            existingBookings,
            now: new Date()
          },
          query.month,
          query.timezone
        )

        return {
          month: query.month,
          timezone: query.timezone,
          hostTimezone: host.timezone,
          availableDates
        }
      })
    )
    .handle("getSlots", ({ params, query }) =>
      Effect.gen(function* () {
        const parsedDate = parseYmd(query.date)
        if (!parsedDate) {
          return yield* new BadRequestError({
            message: "date は YYYY-MM-DD 形式で指定してください。"
          })
        }
        if (!isValidTimezone(query.timezone)) {
          return yield* new BadRequestError({
            message: "無効なタイムゾーンが指定されました。"
          })
        }

        const [host, eventType, overrides] = yield* Effect.all([
          dbGetHostSettings(),
          dbGetEventTypeBySlug(params.slug, { activeOnly: true }),
          dbListDateOverrides()
        ])

        if (!eventType) {
          return yield* new NotFoundError({
            message: "指定された予約メニューが見つかりません。"
          })
        }

        const rules = yield* dbListAvailabilityRulesForSchedule(eventType.availabilityScheduleId)

        const durationRes = resolveEffectiveDuration(eventType, query.duration)
        if (!durationRes.ok) {
          return yield* new BadRequestError({ message: durationRes.message })
        }
        const effectiveEventType = {
          ...eventType,
          durationMinutes: durationRes.durationMinutes
        }

        const nextYmd = addDaysYmd(query.date, 1)
        const parsedNext = parseYmd(nextYmd)!
        const rangeStart = new Date(
          zonedWallTimeToUtc(
            parsedDate.year,
            parsedDate.month,
            parsedDate.day,
            0,
            0,
            query.timezone
          ).getTime() -
            2 * DAY_MS
        )
        const rangeEnd = new Date(
          zonedWallTimeToUtc(
            parsedNext.year,
            parsedNext.month,
            parsedNext.day,
            0,
            0,
            query.timezone
          ).getTime() +
            2 * DAY_MS
        )

        const [d1Bookings, googleBusy] = yield* Effect.all([
          dbListConfirmedBookingIntervals(rangeStart.toISOString(), rangeEnd.toISOString()),
          fetchAllGoogleBusyIntervals(rangeStart.toISOString(), rangeEnd.toISOString())
        ])
        const existingBookings = [...d1Bookings, ...googleBusy]

        const slots = computeSlotsForAttendeeDate(
          {
            eventType: effectiveEventType,
            hostTimezone: host.timezone,
            rules,
            overrides,
            existingBookings,
            now: new Date()
          },
          query.date,
          query.timezone
        )

        return {
          date: query.date,
          timezone: query.timezone,
          hostTimezone: host.timezone,
          slots
        }
      })
    )
    .handle("getRecommendedSlots", ({ params, query }) =>
      Effect.gen(function* () {
        const parsedDate = parseYmd(query.date)
        if (!parsedDate) {
          return yield* new BadRequestError({
            message: "date は YYYY-MM-DD 形式で指定してください。"
          })
        }
        if (!isValidTimezone(query.timezone)) {
          return yield* new BadRequestError({
            message: "無効なタイムゾーンが指定されました。"
          })
        }

        const workerEnv = yield* WorkerEnv
        const env = workerEnv.get()
        if (!env.AI) {
          return { enabled: false, recommendations: [] }
        }

        const [host, eventType, overrides] = yield* Effect.all([
          dbGetHostSettings(),
          dbGetEventTypeBySlug(params.slug, { activeOnly: true }),
          dbListDateOverrides()
        ])

        if (!eventType) {
          return yield* new NotFoundError({
            message: "指定された予約メニューが見つかりません。"
          })
        }

        const durationRes = resolveEffectiveDuration(eventType, query.duration)
        if (!durationRes.ok) {
          return yield* new BadRequestError({ message: durationRes.message })
        }

        const nextYmd = addDaysYmd(query.date, 1)
        const parsedNext = parseYmd(nextYmd)!
        const rangeStart = new Date(
          zonedWallTimeToUtc(
            parsedDate.year,
            parsedDate.month,
            parsedDate.day,
            0,
            0,
            query.timezone
          ).getTime() -
            2 * DAY_MS
        )
        const rangeEnd = new Date(
          zonedWallTimeToUtc(
            parsedNext.year,
            parsedNext.month,
            parsedNext.day,
            0,
            0,
            query.timezone
          ).getTime() +
            2 * DAY_MS
        )

        const googleStatus = yield* fetchAllGoogleBusyIntervalsWithStatus(
          rangeStart.toISOString(),
          rangeEnd.toISOString()
        )
        if (!googleStatus.connected || googleStatus.busy.length === 0) {
          return { enabled: false, recommendations: [] }
        }

        const [rules, d1Bookings] = yield* Effect.all([
          dbListAvailabilityRulesForSchedule(eventType.availabilityScheduleId),
          dbListConfirmedBookingIntervals(rangeStart.toISOString(), rangeEnd.toISOString())
        ])

        const effectiveEventType = {
          ...eventType,
          durationMinutes: durationRes.durationMinutes
        }
        const now = new Date()

        const unblockedSlots = computeSlotsForAttendeeDate(
          {
            eventType: effectiveEventType,
            hostTimezone: host.timezone,
            rules,
            overrides,
            existingBookings: [],
            now
          },
          query.date,
          query.timezone
        )

        const availableSlots = computeSlotsForAttendeeDate(
          {
            eventType: effectiveEventType,
            hostTimezone: host.timezone,
            rules,
            overrides,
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
            hostTimezone: host.timezone,
            durationMinutes: durationRes.durationMinutes
          })
        )
      })
    )
    .handle("createBooking", ({ payload, request }) =>
      Effect.gen(function* () {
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
        if (!isValidTimezone(payload.attendeeTimezone)) {
          return yield* new BadRequestError({
            message: "無効なタイムゾーンが指定されました。"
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

        const [host, eventType, overrides] = yield* Effect.all([
          dbGetHostSettings(),
          dbGetEventTypeBySlug(payload.eventTypeSlug, { activeOnly: true }),
          dbListDateOverrides()
        ])

        if (!eventType) {
          return yield* new NotFoundError({
            message: "指定された予約メニューが見つかりません。"
          })
        }

        const rules = yield* dbListAvailabilityRulesForSchedule(eventType.availabilityScheduleId)

        const durationRes = resolveEffectiveDuration(eventType, payload.durationMinutes)
        if (!durationRes.ok) {
          return yield* new BadRequestError({ message: durationRes.message })
        }
        const effectiveDuration = durationRes.durationMinutes
        const effectiveEventType = {
          ...eventType,
          durationMinutes: effectiveDuration
        }

        const rangeStart = new Date(startDate.getTime() - DAY_MS)
        const rangeEnd = new Date(startDate.getTime() + DAY_MS)
        const [d1Bookings, googleBusy] = yield* Effect.all([
          dbListConfirmedBookingIntervals(rangeStart.toISOString(), rangeEnd.toISOString()),
          fetchAllGoogleBusyIntervals(rangeStart.toISOString(), rangeEnd.toISOString())
        ])
        const existingBookings = [...d1Bookings, ...googleBusy]

        const bookable = isExactSlotBookable(
          {
            eventType: effectiveEventType,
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
            message: "選択された時間枠はすでに予約されているか、受付対象外です。別の時間枠をお選びください。"
          })
        }

        const startMs = startDate.getTime()
        const endMs = startMs + effectiveDuration * MINUTE_MS
        const blockedStartMs = startMs - eventType.bufferBeforeMinutes * MINUTE_MS
        const blockedEndMs = endMs + eventType.bufferAfterMinutes * MINUTE_MS
        const initialStatus = eventType.requiresApproval ? "pending" : "confirmed"

        const created = yield* dbCreateBookingAtomic({
          eventType,
          durationMinutes: effectiveDuration,
          host,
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
        const [d1Bookings, googleBusy] = yield* Effect.all([
          dbListConfirmedBookingIntervals(rangeStart.toISOString(), rangeEnd.toISOString()),
          fetchAllGoogleBusyIntervals(rangeStart.toISOString(), rangeEnd.toISOString())
        ])
        const existingBookings = [...d1Bookings, ...googleBusy]

        const bookedDuration = existing.eventDurationMinutes
        const effectiveEventType = {
          ...eventType,
          durationMinutes: bookedDuration
        }

        const bookable = isExactSlotBookable(
          {
            eventType: effectiveEventType,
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
