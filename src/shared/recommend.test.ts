import { describe, expect, it } from "vitest"
import type { TimeSlot } from "./schemas.ts"
import {
  computeFreeBlocksSumOfSquares,
  mergeSlotsToFreeBlocks,
  recommendDatesFromSlotsByDate,
  recommendTimeSlots
} from "./recommend.ts"

function makeSlots(
  dateYmd: string,
  ranges: ReadonlyArray<readonly [number, number]>,
  durationMin = 30,
  intervalMin = 30
): Array<TimeSlot> {
  const slots: Array<TimeSlot> = []
  for (const [startMin, endMin] of ranges) {
    for (let m = startMin; m + durationMin <= endMin; m += intervalMin) {
      const startIso = new Date(Date.parse(`${dateYmd}T00:00:00.000Z`) + m * 60_000).toISOString()
      const endIso = new Date(
        Date.parse(`${dateYmd}T00:00:00.000Z`) + (m + durationMin) * 60_000
      ).toISOString()
      slots.push({ startAt: startIso, endAt: endIso })
    }
  }
  return slots
}

describe("mergeSlotsToFreeBlocks", () => {
  it("merges overlapping and touching slots into contiguous free blocks", () => {
    const slots = makeSlots(
      "2026-12-07",
      [
        [9 * 60, 10 * 60],
        [11 * 60, 14 * 60]
      ],
      30,
      15
    )

    const blocks = mergeSlotsToFreeBlocks(slots)
    expect(blocks).toHaveLength(2)
    expect(blocks[0]!.durationMin).toBe(60)
    expect(blocks[1]!.durationMin).toBe(180)
    expect(computeFreeBlocksSumOfSquares(blocks)).toBe(60 * 60 + 180 * 180)
  })
})

describe("recommendTimeSlots", () => {
  it("prefers afternoon (>= 12:00) slots over equivalent morning slots while avoiding splitting blocks", () => {
    // UTC morning 09:00-12:00 (180m) vs afternoon 13:00-16:00 (180m)
    const slots = makeSlots(
      "2026-12-07",
      [
        [9 * 60, 12 * 60],
        [13 * 60, 16 * 60]
      ],
      30,
      30
    )

    const recs = recommendTimeSlots(slots, { timeZone: "UTC" })
    expect(recs.length).toBeGreaterThanOrEqual(2)
    // Afternoon block edges (13:00, 15:30) should outrank morning block edges (09:00)
    expect(recs[0]).toBe("2026-12-07T13:00:00.000Z")
    expect(recs).toContain("2026-12-07T15:30:00.000Z")
    // Middle of afternoon block (14:00, 14:30) should not be preferred over edges
    expect(recs).not.toContain("2026-12-07T14:00:00.000Z")
  })

  it("prefers smaller afternoon gaps and spreads recommendations by at least 60 minutes", () => {
    // Afternoon small gap 13:00-13:30 (30m exact fit) + large afternoon block 14:00-18:00 (240m)
    const slots = makeSlots(
      "2026-12-07",
      [
        [13 * 60, 13 * 60 + 30],
        [14 * 60, 18 * 60]
      ],
      30,
      15
    )

    const recs = recommendTimeSlots(slots, { timeZone: "UTC" })
    expect(recs[0]).toBe("2026-12-07T13:00:00.000Z")

    for (let i = 0; i < recs.length; i++) {
      for (let j = i + 1; j < recs.length; j++) {
        const diffMin = Math.abs(Date.parse(recs[i]!) - Date.parse(recs[j]!)) / 60_000
        expect(diffMin).toBeGreaterThanOrEqual(60)
      }
    }
  })

  it("evaluates the 12:00 threshold in the specified timezone (e.g. Asia/Tokyo)", () => {
    // 00:00-03:00 UTC = 09:00-12:00 JST (morning), 04:00-07:00 UTC = 13:00-16:00 JST (afternoon)
    const slots = makeSlots(
      "2026-12-07",
      [
        [0, 3 * 60],
        [4 * 60, 7 * 60]
      ],
      30,
      30
    )

    const recs = recommendTimeSlots(slots, { timeZone: "Asia/Tokyo" })
    expect(recs[0]).toBe("2026-12-07T04:00:00.000Z") // 13:00 JST
  })

  it("returns empty array when there are 2 or fewer slots", () => {
    const slots = makeSlots("2026-12-07", [[9 * 60, 10 * 60]], 30, 30)
    expect(slots).toHaveLength(2)
    expect(recommendTimeSlots(slots, { timeZone: "UTC" })).toEqual([])
  })
})

describe("recommendDatesFromSlotsByDate", () => {
  it("avoids hectic fragmented Mondays and recommends calmer days with large contiguous availability", () => {
    const slotsByDate = new Map<string, ReadonlyArray<TimeSlot>>([
      [
        "2026-12-07",
        makeSlots("2026-12-07", [
          [11 * 60, 12 * 60],
          [14 * 60 + 30, 15 * 60],
          [17 * 60, 18 * 60]
        ])
      ],
      [
        "2026-12-08",
        makeSlots("2026-12-08", [
          [9 * 60, 10 * 60],
          [11 * 60, 14 * 60],
          [15 * 60, 18 * 60]
        ])
      ],
      [
        "2026-12-09",
        makeSlots("2026-12-09", [
          [9 * 60, 10 * 60],
          [10 * 60 + 30, 18 * 60]
        ])
      ],
      ["2026-12-10", makeSlots("2026-12-10", [[9 * 60, 18 * 60]])],
      [
        "2026-12-11",
        makeSlots("2026-12-11", [
          [9 * 60, 11 * 60],
          [17 * 60, 18 * 60]
        ])
      ]
    ])

    const dates = recommendDatesFromSlotsByDate(slotsByDate)
    expect(dates).toEqual(["2026-12-09", "2026-12-10"])
    expect(dates).not.toContain("2026-12-07")
    expect(dates).not.toContain("2026-12-11")
  })

  it("returns empty array when all days have identical spaciousness (no contrast)", () => {
    const slotsByDate = new Map<string, ReadonlyArray<TimeSlot>>([
      ["2026-12-07", makeSlots("2026-12-07", [[9 * 60, 18 * 60]])],
      ["2026-12-08", makeSlots("2026-12-08", [[9 * 60, 18 * 60]])],
      ["2026-12-09", makeSlots("2026-12-09", [[9 * 60, 18 * 60]])]
    ])

    expect(recommendDatesFromSlotsByDate(slotsByDate)).toEqual([])
  })
})
