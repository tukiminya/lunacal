import { Effect } from "effect"
import { resolveEffectiveDuration } from "../../shared/duration.ts"
import { BadRequestError, NotFoundError } from "../../shared/errors.ts"
import {
  dbGetEventTypeBySlug,
  dbGetHostSettings,
  dbListAvailabilityRulesForSchedule,
  dbListConfirmedBookingIntervals,
  dbListDateOverrides
} from "../db/repository.ts"
import {
  addDaysYmd,
  isValidTimezone,
  parseYm,
  parseYmd,
  zonedWallTimeToUtc
} from "../domain/timezone.ts"
import { fetchAllGoogleBusyIntervals } from "../google/calendar.ts"

export const MINUTE_MS = 60_000
export const DAY_MS = 86_400_000

export function computeMonthUtcRange(
  parsedMonth: { readonly year: number; readonly month: number },
  timezone: string
): { readonly rangeStart: Date; readonly rangeEnd: Date } {
  const nextYear = parsedMonth.month === 12 ? parsedMonth.year + 1 : parsedMonth.year
  const nextMonth = parsedMonth.month === 12 ? 1 : parsedMonth.month + 1
  const rangeStart = new Date(
    zonedWallTimeToUtc(parsedMonth.year, parsedMonth.month, 1, 0, 0, timezone).getTime() -
      2 * DAY_MS
  )
  const rangeEnd = new Date(
    zonedWallTimeToUtc(nextYear, nextMonth, 1, 0, 0, timezone).getTime() + 2 * DAY_MS
  )
  return { rangeStart, rangeEnd }
}

export function computeDayUtcRange(
  dateYmd: string,
  parsedDate: { readonly year: number; readonly month: number; readonly day: number },
  timezone: string
): { readonly rangeStart: Date; readonly rangeEnd: Date } {
  const nextYmd = addDaysYmd(dateYmd, 1)
  const parsedNext = parseYmd(nextYmd)!
  const rangeStart = new Date(
    zonedWallTimeToUtc(
      parsedDate.year,
      parsedDate.month,
      parsedDate.day,
      0,
      0,
      timezone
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
      timezone
    ).getTime() +
      2 * DAY_MS
  )
  return { rangeStart, rangeEnd }
}

export const loadSlotContextForSlug = (input: {
  readonly slug: string
  readonly timezone: string
  readonly rawDuration: string | number | undefined
}) =>
  Effect.gen(function* () {
    if (!isValidTimezone(input.timezone)) {
      return yield* new BadRequestError({
        message: "無効なタイムゾーンが指定されました。"
      })
    }

    const [host, eventType, overrides] = yield* Effect.all([
      dbGetHostSettings(),
      dbGetEventTypeBySlug(input.slug, { activeOnly: true }),
      dbListDateOverrides()
    ])

    if (!eventType) {
      return yield* new NotFoundError({
        message: "指定された予約メニューが見つかりません。"
      })
    }

    const durationRes = resolveEffectiveDuration(eventType, input.rawDuration)
    if (!durationRes.ok) {
      return yield* new BadRequestError({ message: durationRes.message })
    }

    const rules = yield* dbListAvailabilityRulesForSchedule(eventType.availabilityScheduleId)

    return {
      host,
      eventType,
      effectiveEventType: {
        ...eventType,
        durationMinutes: durationRes.durationMinutes
      },
      durationMinutes: durationRes.durationMinutes,
      rules,
      overrides
    }
  })

export const fetchCombinedBusyIntervals = (rangeStart: Date, rangeEnd: Date) =>
  Effect.all([
    dbListConfirmedBookingIntervals(rangeStart.toISOString(), rangeEnd.toISOString()),
    fetchAllGoogleBusyIntervals(rangeStart.toISOString(), rangeEnd.toISOString())
  ]).pipe(Effect.map(([d1Bookings, googleBusy]) => [...d1Bookings, ...googleBusy]))

export function parseMonthOrFail(month: string) {
  const parsed = parseYm(month)
  if (!parsed) {
    return Effect.fail(
      new BadRequestError({ message: "month は YYYY-MM 形式で指定してください。" })
    )
  }
  return Effect.succeed(parsed)
}

export function parseDateOrFail(date: string) {
  const parsed = parseYmd(date)
  if (!parsed) {
    return Effect.fail(
      new BadRequestError({ message: "date は YYYY-MM-DD 形式で指定してください。" })
    )
  }
  return Effect.succeed(parsed)
}
