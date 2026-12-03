import { recommendDatesFromSlotsByDate } from "../../shared/recommend.ts"
import type { TimeSlot } from "../../shared/schemas.ts"
import {
  addDaysYmd,
  dayOfWeekForYmd,
  formatYmd,
  getDatePartsInTz,
  parseHm,
  parseYm,
  parseYmd,
  zonedWallTimeToUtc
} from "./timezone.ts"

export interface SlotEventConfig {
  readonly durationMinutes: number
  readonly slotIntervalMinutes: number
  readonly bufferBeforeMinutes: number
  readonly bufferAfterMinutes: number
  readonly minNoticeMinutes: number
  readonly maxDaysAhead: number
  readonly allowWeekends: boolean
}

export interface SlotAvailabilityRule {
  readonly dayOfWeek: number
  readonly startTime: string
  readonly endTime: string
}

export interface SlotDateOverride {
  readonly date: string
  readonly isUnavailable: boolean
  readonly startTime: string | null
  readonly endTime: string | null
}

export interface ExistingBookingInterval {
  readonly startAt: string
  readonly endAt: string
  readonly blockedStartAt: string
  readonly blockedEndAt: string
}

export interface SlotComputationInput {
  readonly eventType: SlotEventConfig
  readonly hostTimezone: string
  readonly rules: ReadonlyArray<SlotAvailabilityRule>
  readonly overrides: ReadonlyArray<SlotDateOverride>
  readonly existingBookings: ReadonlyArray<ExistingBookingInterval>
  readonly now: Date
}

interface ParsedBookingInterval {
  readonly startMs: number
  readonly endMs: number
  readonly blockedStartMs: number
  readonly blockedEndMs: number
}

const MINUTE_MS = 60_000
const DAY_MS = 86_400_000

function hasConflict(
  candStartMs: number,
  candEndMs: number,
  bufferBeforeMs: number,
  bufferAfterMs: number,
  bookings: ReadonlyArray<ParsedBookingInterval>
): boolean {
  const candBlockedStartMs = candStartMs - bufferBeforeMs
  const candBlockedEndMs = candEndMs + bufferAfterMs

  for (const booking of bookings) {
    // Conflict if existing booking's buffered range overlaps candidate's actual meeting,
    // OR candidate's buffered range overlaps existing booking's actual meeting.
    const overlapsExistingBuffer =
      booking.blockedStartMs < candEndMs && booking.blockedEndMs > candStartMs
    const overlapsCandidateBuffer =
      booking.startMs < candBlockedEndMs && booking.endMs > candBlockedStartMs
    if (overlapsExistingBuffer || overlapsCandidateBuffer) {
      return true
    }
  }
  return false
}

export function computeSlotsForRange(
  input: SlotComputationInput,
  rangeStartUtc: Date,
  rangeEndUtc: Date
): ReadonlyArray<TimeSlot> {
  const { eventType, hostTimezone, rules, overrides, existingBookings, now } = input
  const durationMs = eventType.durationMinutes * MINUTE_MS
  const bufferBeforeMs = eventType.bufferBeforeMinutes * MINUTE_MS
  const bufferAfterMs = eventType.bufferAfterMinutes * MINUTE_MS
  const minBookableMs = now.getTime() + eventType.minNoticeMinutes * MINUTE_MS
  const maxBookableMs = now.getTime() + eventType.maxDaysAhead * DAY_MS

  const effectiveStartMs = Math.max(rangeStartUtc.getTime(), minBookableMs)
  const effectiveEndMs = Math.min(rangeEndUtc.getTime(), maxBookableMs + MINUTE_MS)
  if (effectiveStartMs >= effectiveEndMs) {
    return []
  }

  const parsedBookings: Array<ParsedBookingInterval> = existingBookings.map((b) => ({
    startMs: Date.parse(b.startAt),
    endMs: Date.parse(b.endAt),
    blockedStartMs: Date.parse(b.blockedStartAt),
    blockedEndMs: Date.parse(b.blockedEndAt)
  }))

  const overridesByDate = new Map<string, SlotDateOverride>()
  for (const override of overrides) {
    overridesByDate.set(override.date, override)
  }

  const rulesByDay = new Map<number, Array<{ startMin: number; endMin: number }>>()
  for (const rule of rules) {
    const startMin = parseHm(rule.startTime)
    const endMin = parseHm(rule.endTime)
    if (startMin === null || endMin === null || endMin <= startMin) continue
    const list = rulesByDay.get(rule.dayOfWeek) ?? []
    list.push({ startMin, endMin })
    rulesByDay.set(rule.dayOfWeek, list)
  }

  // Pad host dates by +/- 1 day to handle any timezone offset cleanly
  const startHostParts = getDatePartsInTz(new Date(effectiveStartMs - DAY_MS), hostTimezone)
  const endHostParts = getDatePartsInTz(new Date(effectiveEndMs + DAY_MS), hostTimezone)
  let currentYmd = formatYmd(startHostParts.year, startHostParts.month, startHostParts.day)
  const lastYmd = formatYmd(endHostParts.year, endHostParts.month, endHostParts.day)

  const seenStartMs = new Set<number>()
  const slots: Array<{ startMs: number; endMs: number }> = []

  while (currentYmd <= lastYmd) {
    const parsedYmd = parseYmd(currentYmd)
    if (parsedYmd) {
      const dow = dayOfWeekForYmd(currentYmd)
      const isWeekend = dow === 0 || dow === 6
      if (!eventType.allowWeekends && isWeekend) {
        currentYmd = addDaysYmd(currentYmd, 1)
        continue
      }

      const override = overridesByDate.get(currentYmd)
      let windows: ReadonlyArray<{ startMin: number; endMin: number }> = []

      if (override) {
        if (!override.isUnavailable && override.startTime && override.endTime) {
          const s = parseHm(override.startTime)
          const e = parseHm(override.endTime)
          if (s !== null && e !== null && e > s) {
            windows = [{ startMin: s, endMin: e }]
          }
        }
      } else {
        windows = rulesByDay.get(dow) ?? []
      }

      for (const window of windows) {
        for (
          let cursorMin = window.startMin;
          cursorMin + eventType.durationMinutes <= window.endMin;
          cursorMin += eventType.slotIntervalMinutes
        ) {
          const hour = Math.floor(cursorMin / 60)
          const minute = cursorMin % 60
          const slotStartDate = zonedWallTimeToUtc(
            parsedYmd.year,
            parsedYmd.month,
            parsedYmd.day,
            hour,
            minute,
            hostTimezone
          )
          const slotStartMs = slotStartDate.getTime()
          const slotEndMs = slotStartMs + durationMs

          if (slotStartMs < rangeStartUtc.getTime() || slotStartMs >= rangeEndUtc.getTime()) {
            continue
          }
          if (slotStartMs < minBookableMs || slotStartMs > maxBookableMs) {
            continue
          }
          if (seenStartMs.has(slotStartMs)) {
            continue
          }
          if (hasConflict(slotStartMs, slotEndMs, bufferBeforeMs, bufferAfterMs, parsedBookings)) {
            continue
          }

          seenStartMs.add(slotStartMs)
          slots.push({ startMs: slotStartMs, endMs: slotEndMs })
        }
      }
    }

    currentYmd = addDaysYmd(currentYmd, 1)
  }

  slots.sort((a, b) => a.startMs - b.startMs)

  return slots.map((s) => ({
    startAt: new Date(s.startMs).toISOString(),
    endAt: new Date(s.endMs).toISOString()
  }))
}

export function computeSlotsForAttendeeDate(
  input: SlotComputationInput,
  attendeeDateYmd: string,
  attendeeTimezone: string
): ReadonlyArray<TimeSlot> {
  const parsed = parseYmd(attendeeDateYmd)
  if (!parsed) return []
  const nextYmd = addDaysYmd(attendeeDateYmd, 1)
  const parsedNext = parseYmd(nextYmd)!

  const rangeStartUtc = zonedWallTimeToUtc(
    parsed.year,
    parsed.month,
    parsed.day,
    0,
    0,
    attendeeTimezone
  )
  const rangeEndUtc = zonedWallTimeToUtc(
    parsedNext.year,
    parsedNext.month,
    parsedNext.day,
    0,
    0,
    attendeeTimezone
  )

  return computeSlotsForRange(input, rangeStartUtc, rangeEndUtc)
}

export function computeAvailableDatesSummaryForAttendeeMonth(
  input: SlotComputationInput,
  monthYm: string,
  attendeeTimezone: string
): {
  readonly availableDates: ReadonlyArray<string>
  readonly recommendedDates: ReadonlyArray<string>
} {
  const parsed = parseYm(monthYm)
  if (!parsed) return { availableDates: [], recommendedDates: [] }

  const nextMonthYear = parsed.month === 12 ? parsed.year + 1 : parsed.year
  const nextMonth = parsed.month === 12 ? 1 : parsed.month + 1

  const rangeStartUtc = zonedWallTimeToUtc(parsed.year, parsed.month, 1, 0, 0, attendeeTimezone)
  const rangeEndUtc = zonedWallTimeToUtc(nextMonthYear, nextMonth, 1, 0, 0, attendeeTimezone)

  const slots = computeSlotsForRange(input, rangeStartUtc, rangeEndUtc)
  const slotsByDate = new Map<string, Array<TimeSlot>>()
  for (const slot of slots) {
    const parts = getDatePartsInTz(new Date(slot.startAt), attendeeTimezone)
    const ymd = formatYmd(parts.year, parts.month, parts.day)
    const list = slotsByDate.get(ymd) ?? []
    list.push(slot)
    slotsByDate.set(ymd, list)
  }

  const availableDates = Array.from(slotsByDate.keys()).sort()
  const recommendedDates = recommendDatesFromSlotsByDate(slotsByDate)

  return {
    availableDates,
    recommendedDates
  }
}

export function computeAvailableDatesForAttendeeMonth(
  input: SlotComputationInput,
  monthYm: string,
  attendeeTimezone: string
): ReadonlyArray<string> {
  return computeAvailableDatesSummaryForAttendeeMonth(input, monthYm, attendeeTimezone)
    .availableDates
}

export function isExactSlotBookable(
  input: SlotComputationInput,
  requestedStartUtc: Date
): boolean {
  const ms = requestedStartUtc.getTime()
  if (Number.isNaN(ms)) return false
  const slots = computeSlotsForRange(
    input,
    new Date(ms - MINUTE_MS),
    new Date(ms + MINUTE_MS)
  )
  return slots.some((slot) => Date.parse(slot.startAt) === ms)
}
