import { describe, expect, it, vi } from "vitest"
import { filterRelevantGoogleBusy, recommendSlotsWithAi } from "./recommendSlots.ts"

const UNBLOCKED_SLOTS = [
  { startAt: "2026-12-07T00:00:00.000Z", endAt: "2026-12-07T00:30:00.000Z" }, // 09:00-09:30 JST
  { startAt: "2026-12-07T01:00:00.000Z", endAt: "2026-12-07T01:30:00.000Z" }, // 10:00-10:30 JST
  { startAt: "2026-12-07T02:00:00.000Z", endAt: "2026-12-07T02:30:00.000Z" }, // 11:00-11:30 JST
  { startAt: "2026-12-07T04:00:00.000Z", endAt: "2026-12-07T04:30:00.000Z" } // 13:00-13:30 JST
]

const AVAILABLE_SLOTS = [
  { startAt: "2026-12-07T01:00:00.000Z", endAt: "2026-12-07T01:30:00.000Z" },
  { startAt: "2026-12-07T02:00:00.000Z", endAt: "2026-12-07T02:30:00.000Z" },
  { startAt: "2026-12-07T04:00:00.000Z", endAt: "2026-12-07T04:30:00.000Z" }
]

const IN_WINDOW_BUSY = [
  {
    startAt: "2026-12-07T00:00:00.000Z",
    endAt: "2026-12-07T00:45:00.000Z",
    blockedStartAt: "2026-12-07T00:00:00.000Z",
    blockedEndAt: "2026-12-07T00:45:00.000Z"
  }
]

const OUTSIDE_WINDOW_BUSY = [
  {
    startAt: "2026-12-07T11:00:00.000Z", // 20:00-21:00 JST (outside 09:00-13:30)
    endAt: "2026-12-07T12:00:00.000Z",
    blockedStartAt: "2026-12-07T11:00:00.000Z",
    blockedEndAt: "2026-12-07T12:00:00.000Z"
  }
]

describe("filterRelevantGoogleBusy", () => {
  it("keeps busy intervals overlapping or touching the bookable window and drops outside events", () => {
    expect(filterRelevantGoogleBusy(IN_WINDOW_BUSY, UNBLOCKED_SLOTS)).toHaveLength(1)
    expect(filterRelevantGoogleBusy(OUTSIDE_WINDOW_BUSY, UNBLOCKED_SLOTS)).toHaveLength(0)
    expect(filterRelevantGoogleBusy([], UNBLOCKED_SLOTS)).toHaveLength(0)
  })
})

describe("recommendSlotsWithAi", () => {
  it("does NOT invoke Workers AI when Google Calendar is not connected", async () => {
    const run = vi.fn()
    const res = await recommendSlotsWithAi({
      ai: { run } as unknown as Ai,
      googleCalendarConnected: false,
      googleBusyIntervals: IN_WINDOW_BUSY,
      unblockedSlots: UNBLOCKED_SLOTS,
      availableSlots: AVAILABLE_SLOTS,
      hostTimezone: "Asia/Tokyo",
      durationMinutes: 30
    })

    expect(run).not.toHaveBeenCalled()
    expect(res).toEqual({ enabled: false, recommendations: [] })
  })

  it("does NOT invoke Workers AI when there are no Google Calendar events in the bookable window", async () => {
    const run = vi.fn()
    const res = await recommendSlotsWithAi({
      ai: { run } as unknown as Ai,
      googleCalendarConnected: true,
      googleBusyIntervals: OUTSIDE_WINDOW_BUSY,
      unblockedSlots: UNBLOCKED_SLOTS,
      availableSlots: AVAILABLE_SLOTS,
      hostTimezone: "Asia/Tokyo",
      durationMinutes: 30
    })

    expect(run).not.toHaveBeenCalled()
    expect(res).toEqual({ enabled: false, recommendations: [] })
  })

  it("calls Workers AI and filters recommendations to valid candidate slots only", async () => {
    const run = vi.fn(async () => ({
      response: JSON.stringify({
        recommendations: [
          {
            startAt: "2026-12-07T01:00:00.000Z",
            reason: "直前の予定後に15分の余裕がありスムーズです"
          },
          {
            startAt: "2026-12-07T09:99:00.000Z", // invalid hallucinated slot -> must be filtered out
            reason: "hallucinated"
          },
          {
            startAt: "2026-12-07T01:00:00.000Z", // duplicate -> must be deduped
            reason: "duplicate"
          },
          {
            startAt: "2026-12-07T02:00:00.000Z",
            reason: "午前のまとまった空き時間を崩さず確保できます"
          }
        ]
      })
    }))

    const res = await recommendSlotsWithAi({
      ai: { run } as unknown as Ai,
      googleCalendarConnected: true,
      googleBusyIntervals: IN_WINDOW_BUSY,
      unblockedSlots: UNBLOCKED_SLOTS,
      availableSlots: AVAILABLE_SLOTS,
      hostTimezone: "Asia/Tokyo",
      durationMinutes: 30
    })

    expect(run).toHaveBeenCalledTimes(1)
    expect(res).toEqual({
      enabled: true,
      recommendations: [
        {
          startAt: "2026-12-07T01:00:00.000Z",
          reason: "直前の予定後に15分の余裕がありスムーズです"
        },
        {
          startAt: "2026-12-07T02:00:00.000Z",
          reason: "午前のまとまった空き時間を崩さず確保できます"
        }
      ]
    })
  })
})
