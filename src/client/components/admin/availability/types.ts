import type { AvailabilityRuleInput } from "../../../../shared/schemas.ts"

export const DAYS: ReadonlyArray<{
  readonly dow: number
  readonly label: string
  readonly short: string
}> = [
  { dow: 0, label: "日曜日", short: "日" },
  { dow: 1, label: "月曜日", short: "月" },
  { dow: 2, label: "火曜日", short: "火" },
  { dow: 3, label: "水曜日", short: "水" },
  { dow: 4, label: "木曜日", short: "木" },
  { dow: 5, label: "金曜日", short: "金" },
  { dow: 6, label: "土曜日", short: "土" }
]

export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6] as const
export const WEEKDAYS = [1, 2, 3, 4, 5] as const
export const WEEKENDS = [0, 6] as const

export interface TimeRange {
  startTime: string
  endTime: string
}

export type WeeklyMap = Record<number, Array<TimeRange>>

export function buildWeeklyMap(rules: ReadonlyArray<AvailabilityRuleInput>): WeeklyMap {
  const map: WeeklyMap = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] }
  for (const r of rules) {
    map[r.dayOfWeek]?.push({ startTime: r.startTime, endTime: r.endTime })
  }
  return map
}

export function cloneRanges(ranges: ReadonlyArray<TimeRange>): Array<TimeRange> {
  return ranges.map((r) => ({ startTime: r.startTime, endTime: r.endTime }))
}

export function formatDayNames(days: ReadonlyArray<number>): string {
  const ordered = DAYS.filter((d) => days.includes(d.dow)).map((d) => d.short)
  return ordered.join("・")
}
