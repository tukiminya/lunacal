import { describe, expect, it } from "vitest"
import {
  computeAvailableDatesForAttendeeMonth,
  computeSlotsForAttendeeDate,
  isExactSlotBookable,
  type SlotComputationInput
} from "./slots.ts"

const BASE_EVENT = {
  durationMinutes: 30,
  slotIntervalMinutes: 30,
  bufferBeforeMinutes: 0,
  bufferAfterMinutes: 0,
  minNoticeMinutes: 60,
  maxDaysAhead: 30
}

function makeInput(overrides: Partial<SlotComputationInput> = {}): SlotComputationInput {
  return {
    eventType: BASE_EVENT,
    hostTimezone: "Asia/Tokyo",
    rules: [
      // Monday (1) 09:00 - 11:00 JST
      { dayOfWeek: 1, startTime: "09:00", endTime: "11:00" }
    ],
    overrides: [],
    existingBookings: [],
    // Sunday 2026-12-06 00:00 UTC (09:00 JST)
    now: new Date("2026-12-06T00:00:00.000Z"),
    ...overrides
  }
}

describe("slot calculation engine", () => {
  it("generates slots within host working hours converted to UTC", () => {
    // 2026-12-07 is Monday
    const slots = computeSlotsForAttendeeDate(makeInput(), "2026-12-07", "Asia/Tokyo")
    expect(slots).toEqual([
      { startAt: "2026-12-07T00:00:00.000Z", endAt: "2026-12-07T00:30:00.000Z" },
      { startAt: "2026-12-07T00:30:00.000Z", endAt: "2026-12-07T01:00:00.000Z" },
      { startAt: "2026-12-07T01:00:00.000Z", endAt: "2026-12-07T01:30:00.000Z" },
      { startAt: "2026-12-07T01:30:00.000Z", endAt: "2026-12-07T02:00:00.000Z" }
    ])
  })

  it("projects host availability accurately into another attendee timezone", () => {
    // Monday 09:00-11:00 JST is Sunday 19:00-21:00 America/New_York (EST, UTC-5)
    const slotsOnSundayEst = computeSlotsForAttendeeDate(
      makeInput(),
      "2026-12-06",
      "America/New_York"
    )
    expect(slotsOnSundayEst).toHaveLength(4)
    expect(slotsOnSundayEst[0]?.startAt).toBe("2026-12-07T00:00:00.000Z")

    const datesEst = computeAvailableDatesForAttendeeMonth(
      makeInput(),
      "2026-12",
      "America/New_York"
    )
    expect(datesEst).toContain("2026-12-06")
    expect(datesEst).not.toContain("2026-12-07")
  })

  it("respects existing bookings and before/after buffers", () => {
    const input = makeInput({
      eventType: {
        ...BASE_EVENT,
        bufferBeforeMinutes: 15,
        bufferAfterMinutes: 15
      },
      existingBookings: [
        {
          // Booked 09:30 - 10:00 JST (00:30 - 01:00 UTC), buffered 00:15 - 01:15 UTC
          startAt: "2026-12-07T00:30:00.000Z",
          endAt: "2026-12-07T01:00:00.000Z",
          blockedStartAt: "2026-12-07T00:15:00.000Z",
          blockedEndAt: "2026-12-07T01:15:00.000Z"
        }
      ]
    })

    const slots = computeSlotsForAttendeeDate(input, "2026-12-07", "Asia/Tokyo")
    // 09:00-09:30 overlaps buffered 09:15-10:15; 09:30-10:00 is booked; 10:00-10:30 overlaps buffered end 10:15
    // Only 10:30-11:00 JST (01:30-02:00 UTC) remains valid!
    expect(slots).toEqual([
      { startAt: "2026-12-07T01:30:00.000Z", endAt: "2026-12-07T02:00:00.000Z" }
    ])
  })

  it("applies full-day unavailable and custom-hours date overrides", () => {
    const input = makeInput({
      overrides: [
        // Block Monday 2026-12-07 completely
        { date: "2026-12-07", isUnavailable: true, startTime: null, endTime: null },
        // Open Tuesday 2026-12-08 for 14:00-15:00 JST
        { date: "2026-12-08", isUnavailable: false, startTime: "14:00", endTime: "15:00" }
      ]
    })

    expect(computeSlotsForAttendeeDate(input, "2026-12-07", "Asia/Tokyo")).toEqual([])
    expect(computeSlotsForAttendeeDate(input, "2026-12-08", "Asia/Tokyo")).toEqual([
      { startAt: "2026-12-08T05:00:00.000Z", endAt: "2026-12-08T05:30:00.000Z" },
      { startAt: "2026-12-08T05:30:00.000Z", endAt: "2026-12-08T06:00:00.000Z" }
    ])
  })

  it("enforces minNoticeMinutes and exact slot alignment", () => {
    // now = Monday 2026-12-07 00:15 UTC (09:15 JST), minNotice = 60m -> earliest bookable is 01:15 UTC
    const input = makeInput({
      now: new Date("2026-12-07T00:15:00.000Z")
    })
    const slots = computeSlotsForAttendeeDate(input, "2026-12-07", "Asia/Tokyo")
    expect(slots).toEqual([
      { startAt: "2026-12-07T01:30:00.000Z", endAt: "2026-12-07T02:00:00.000Z" }
    ])

    expect(isExactSlotBookable(input, new Date("2026-12-07T01:30:00.000Z"))).toBe(true)
    expect(isExactSlotBookable(input, new Date("2026-12-07T01:15:00.000Z"))).toBe(false)
    expect(isExactSlotBookable(input, new Date("2026-12-07T00:00:00.000Z"))).toBe(false)
  })

  it("determines weekend availability solely from availability rules and date overrides", () => {
    const weekdayOnlyRules = [
      { dayOfWeek: 1, startTime: "09:00", endTime: "10:00" } // Monday
    ]
    const rulesWithWeekend = [
      { dayOfWeek: 1, startTime: "09:00", endTime: "10:00" }, // Monday
      { dayOfWeek: 6, startTime: "10:00", endTime: "11:00" }, // Saturday
      { dayOfWeek: 0, startTime: "10:00", endTime: "11:00" } // Sunday
    ]

    // 2026-12-12 is Saturday, 2026-12-13 is Sunday, 2026-12-14 is Monday
    const noWeekendRuleInput = makeInput({ rules: weekdayOnlyRules })
    expect(computeSlotsForAttendeeDate(noWeekendRuleInput, "2026-12-12", "Asia/Tokyo")).toEqual([])
    expect(computeSlotsForAttendeeDate(noWeekendRuleInput, "2026-12-13", "Asia/Tokyo")).toEqual([])
    expect(computeSlotsForAttendeeDate(noWeekendRuleInput, "2026-12-14", "Asia/Tokyo")).toHaveLength(
      2
    )

    const weekendOverrideInput = makeInput({
      rules: weekdayOnlyRules,
      overrides: [
        { date: "2026-12-12", isUnavailable: false, startTime: "10:00", endTime: "11:00" }
      ]
    })
    expect(
      computeSlotsForAttendeeDate(weekendOverrideInput, "2026-12-12", "Asia/Tokyo")
    ).toHaveLength(2)

    const weekendRuleInput = makeInput({ rules: rulesWithWeekend })
    expect(computeSlotsForAttendeeDate(weekendRuleInput, "2026-12-12", "Asia/Tokyo")).toHaveLength(
      2
    )
    expect(computeSlotsForAttendeeDate(weekendRuleInput, "2026-12-13", "Asia/Tokyo")).toHaveLength(
      2
    )
  })
})
