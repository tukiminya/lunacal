export interface ZonedDateParts {
  readonly year: number
  readonly month: number
  readonly day: number
  readonly hour: number
  readonly minute: number
  readonly second: number
  readonly dayOfWeek: number // 0 = Sunday .. 6 = Saturday
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6
}

const formatterCache = new Map<string, Intl.DateTimeFormat>()

function getPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short",
      hourCycle: "h23"
    })
    formatterCache.set(timeZone, formatter)
  }
  return formatter
}

export function isValidTimezone(tz: string): boolean {
  if (!tz || tz.length > 100) return false
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz })
    return true
  } catch {
    return false
  }
}

export function parseYmd(ymd: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const check = new Date(Date.UTC(year, month - 1, day))
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    return null
  }
  return { year, month, day }
}

export function parseYm(ym: string): { year: number; month: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(ym)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  if (month < 1 || month > 12) return null
  return { year, month }
}

export function parseHm(hm: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(hm)
  if (!match) return null
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour === 24 && minute === 0) return 1440
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null
  return hour * 60 + minute
}

export function formatYmd(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

export function addDaysYmd(ymd: string, deltaDays: number): string {
  const parsed = parseYmd(ymd)
  if (!parsed) {
    throw new Error(`Invalid YMD: ${ymd}`)
  }
  const d = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + deltaDays))
  return formatYmd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
}

export function dayOfWeekForYmd(ymd: string): number {
  const parsed = parseYmd(ymd)
  if (!parsed) {
    throw new Error(`Invalid YMD: ${ymd}`)
  }
  return new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day)).getUTCDay()
}

export function getDatePartsInTz(date: Date, timeZone: string): ZonedDateParts {
  const parts = getPartsFormatter(timeZone).formatToParts(date)
  let year = 0
  let month = 0
  let day = 0
  let hour = 0
  let minute = 0
  let second = 0
  let dayOfWeek = 0

  for (const part of parts) {
    switch (part.type) {
      case "year":
        year = Number(part.value)
        break
      case "month":
        month = Number(part.value)
        break
      case "day":
        day = Number(part.value)
        break
      case "hour":
        hour = Number(part.value) === 24 ? 0 : Number(part.value)
        break
      case "minute":
        minute = Number(part.value)
        break
      case "second":
        second = Number(part.value)
        break
      case "weekday":
        dayOfWeek = WEEKDAY_MAP[part.value] ?? 0
        break
    }
  }

  return { year, month, day, hour, minute, second, dayOfWeek }
}

/**
 * Converts a wall-clock timestamp in `timeZone` to a UTC Date.
 * Uses iterative offset correction so DST transitions resolve accurately.
 */
export function zonedWallTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string
): Date {
  const targetAsUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0)
  let guessMs = targetAsUtcMs

  for (let i = 0; i < 3; i++) {
    const parts = getDatePartsInTz(new Date(guessMs), timeZone)
    const renderedAsUtcMs = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
      0
    )
    const diffMs = targetAsUtcMs - renderedAsUtcMs
    if (diffMs === 0) break
    guessMs += diffMs
  }

  return new Date(guessMs)
}
