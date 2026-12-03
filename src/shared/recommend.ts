import type { TimeSlot } from "./schemas.ts"

const MINUTE_MS = 60_000
const DEFAULT_MAX_SLOT_RECOMMENDATIONS = 3
const DEFAULT_MIN_SPREAD_MINUTES = 60
const DEFAULT_MAX_DATES_PER_WEEK = 2
const DEFAULT_MAX_RECOMMENDED_DATES = 8
const AFTERNOON_START_HOUR = 12
const AFTERNOON_SCORE_MULTIPLIER = 1.18

export interface FreeBlock {
  readonly startMs: number
  readonly endMs: number
  readonly durationMin: number
}

/**
 * Merges sorted or unsorted bookable time slots into contiguous free blocks.
 * Overlapping or touching slots (next.startMs <= current.endMs) are combined.
 */
export function mergeSlotsToFreeBlocks(slots: ReadonlyArray<TimeSlot>): ReadonlyArray<FreeBlock> {
  if (slots.length === 0) return []

  const parsed = slots
    .map((s) => ({ startMs: Date.parse(s.startAt), endMs: Date.parse(s.endAt) }))
    .filter((s) => !Number.isNaN(s.startMs) && !Number.isNaN(s.endMs) && s.endMs > s.startMs)
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs)

  if (parsed.length === 0) return []

  const merged: Array<{ startMs: number; endMs: number }> = [
    { startMs: parsed[0]!.startMs, endMs: parsed[0]!.endMs }
  ]

  for (let i = 1; i < parsed.length; i++) {
    const cur = parsed[i]!
    const last = merged[merged.length - 1]!
    if (cur.startMs <= last.endMs) {
      if (cur.endMs > last.endMs) {
        last.endMs = cur.endMs
      }
    } else {
      merged.push({ startMs: cur.startMs, endMs: cur.endMs })
    }
  }

  return merged.map((b) => ({
    startMs: b.startMs,
    endMs: b.endMs,
    durationMin: (b.endMs - b.startMs) / MINUTE_MS
  }))
}

/**
 * Computes the Sum-of-Squares ($\sum l_i^2$) of contiguous free block durations in minutes.
 * Higher values mean larger uninterrupted focus blocks (less fragmentation).
 */
export function computeFreeBlocksSumOfSquares(blocks: ReadonlyArray<FreeBlock>): number {
  let total = 0
  for (const block of blocks) {
    total += block.durationMin * block.durationMin
  }
  return total
}

function getHourInTimezone(startMs: number, timeZone: string): number {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      hourCycle: "h23"
    }).formatToParts(new Date(startMs))
    const hourStr = parts.find((p) => p.type === "hour")?.value
    const hour = hourStr ? Number(hourStr) : Number.NaN
    return Number.isNaN(hour) ? new Date(startMs).getUTCHours() : hour % 24
  } catch {
    return new Date(startMs).getUTCHours()
  }
}

export interface RecommendTimeSlotsOptions {
  readonly timeZone?: string
  readonly maxResults?: number
  readonly minSpreadMinutes?: number
}

/**
 * Deterministically recommends optimal time slots on a day by maximizing the
 * Sum-of-Squares ($\sum l_i^2$) of remaining contiguous free blocks after booking,
 * with a preference boost for afternoon slots (>= 12:00 in the target timezone).
 *
 * Returns an array of recommended `startAt` ISO strings.
 */
export function recommendTimeSlots(
  slots: ReadonlyArray<TimeSlot>,
  options: RecommendTimeSlotsOptions = {}
): ReadonlyArray<string> {
  if (slots.length <= 2) return []

  const maxResults = options.maxResults ?? DEFAULT_MAX_SLOT_RECOMMENDATIONS
  const minSpreadMs = (options.minSpreadMinutes ?? DEFAULT_MIN_SPREAD_MINUTES) * MINUTE_MS
  const timeZone = options.timeZone ?? "Asia/Tokyo"

  const blocks = mergeSlotsToFreeBlocks(slots)
  if (blocks.length === 0) return []

  const totalSumSq = computeFreeBlocksSumOfSquares(blocks)

  interface ScoredCandidate {
    readonly startAt: string
    readonly startMs: number
    readonly score: number
  }

  const scored: Array<ScoredCandidate> = []
  for (const slot of slots) {
    const startMs = Date.parse(slot.startAt)
    const endMs = Date.parse(slot.endAt)
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) continue

    const block = blocks.find((b) => startMs >= b.startMs && endMs <= b.endMs)
    if (!block) continue

    const leftMin = (startMs - block.startMs) / MINUTE_MS
    const rightMin = (block.endMs - endMs) / MINUTE_MS
    const sumSqAfter =
      totalSumSq - block.durationMin * block.durationMin + leftMin * leftMin + rightMin * rightMin

    const hour = getHourInTimezone(startMs, timeZone)
    const score = hour >= AFTERNOON_START_HOUR ? sumSqAfter * AFTERNOON_SCORE_MULTIPLIER : sumSqAfter

    scored.push({
      startAt: slot.startAt,
      startMs,
      score
    })
  }

  if (scored.length === 0) return []

  let maxScore = Number.NEGATIVE_INFINITY
  let minScore = Number.POSITIVE_INFINITY
  for (const c of scored) {
    if (c.score > maxScore) maxScore = c.score
    if (c.score < minScore) minScore = c.score
  }

  if (maxScore <= minScore) {
    return []
  }

  scored.sort((a, b) => b.score - a.score || a.startMs - b.startMs)

  const picked: Array<ScoredCandidate> = []
  for (const candidate of scored) {
    const tooClose = picked.some((p) => Math.abs(p.startMs - candidate.startMs) < minSpreadMs)
    if (tooClose) continue

    const relativeQuality = (candidate.score - minScore) / (maxScore - minScore)
    if (picked.length > 0 && relativeQuality < 0.5) {
      continue
    }

    picked.push(candidate)
    if (picked.length >= maxResults) break
  }

  return picked.map((c) => c.startAt)
}

export interface RecommendDatesOptions {
  readonly maxPerWeek?: number
  readonly maxTotal?: number
}

function getIsoWeekKey(ymd: string): string {
  const [yStr, mStr, dStr] = ymd.split("-")
  const date = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr)))
  const dayNum = (date.getUTCDay() + 6) % 7
  date.setUTCDate(date.getUTCDate() - dayNum + 3)
  const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4))
  const firstDayNum = (firstThursday.getUTCDay() + 6) % 7
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDayNum + 3)
  const weekNo = 1 + Math.round((date.getTime() - firstThursday.getTime()) / (7 * 86_400_000))
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`
}

/**
 * Recommends spacious dates within a month using each date's free-block
 * Sum-of-Squares ($\sum l_i^2$).
 *
 * Returns an array of recommended `YYYY-MM-DD` strings.
 */
export function recommendDatesFromSlotsByDate(
  slotsByDate: ReadonlyMap<string, ReadonlyArray<TimeSlot>>,
  options: RecommendDatesOptions = {}
): ReadonlyArray<string> {
  if (slotsByDate.size < 2) return []

  const maxPerWeek = options.maxPerWeek ?? DEFAULT_MAX_DATES_PER_WEEK
  const maxTotal = options.maxTotal ?? DEFAULT_MAX_RECOMMENDED_DATES

  interface ScoredDate {
    readonly date: string
    readonly weekKey: string
    readonly sumSq: number
  }

  const scoredDates: Array<ScoredDate> = []
  for (const [date, daySlots] of slotsByDate.entries()) {
    if (daySlots.length === 0) continue
    const blocks = mergeSlotsToFreeBlocks(daySlots)
    if (blocks.length === 0) continue

    scoredDates.push({
      date,
      weekKey: getIsoWeekKey(date),
      sumSq: computeFreeBlocksSumOfSquares(blocks)
    })
  }

  if (scoredDates.length < 2) return []

  let maxSumSq = Number.NEGATIVE_INFINITY
  let minSumSq = Number.POSITIVE_INFINITY
  for (const d of scoredDates) {
    if (d.sumSq > maxSumSq) maxSumSq = d.sumSq
    if (d.sumSq < minSumSq) minSumSq = d.sumSq
  }

  if (maxSumSq <= minSumSq * 1.15) {
    return []
  }

  const minQualifyingScore = Math.max(maxSumSq * 0.65, minSumSq * 1.25)

  const byWeek = new Map<string, Array<ScoredDate>>()
  for (const d of scoredDates) {
    const list = byWeek.get(d.weekKey) ?? []
    list.push(d)
    byWeek.set(d.weekKey, list)
  }

  const selected: Array<ScoredDate> = []
  const sortedWeeks = Array.from(byWeek.keys()).sort()
  for (const weekKey of sortedWeeks) {
    const weekDates = byWeek.get(weekKey) ?? []
    const qualifying = weekDates
      .filter((d) => d.sumSq >= minQualifyingScore)
      .sort((a, b) => b.sumSq - a.sumSq || a.date.localeCompare(b.date))
      .slice(0, maxPerWeek)

    selected.push(...qualifying)
  }

  selected.sort((a, b) => a.date.localeCompare(b.date))

  return selected.slice(0, maxTotal).map((d) => d.date)
}
