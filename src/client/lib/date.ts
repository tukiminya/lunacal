import type { BookingDetail } from "../../shared/schemas.ts"

export const COMMON_TIMEZONES: ReadonlyArray<string> = [
  "Asia/Tokyo",
  "Asia/Seoul",
  "Asia/Singapore",
  "Asia/Taipei",
  "Asia/Shanghai",
  "Australia/Sydney",
  "Pacific/Auckland",
  "UTC",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles"
]

export function getBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Tokyo"
  } catch {
    return "Asia/Tokyo"
  }
}

export function getTimezoneOptions(currentTz?: string): ReadonlyArray<string> {
  const set = new Set<string>(COMMON_TIMEZONES)
  const browserTz = getBrowserTimezone()
  set.add(browserTz)
  if (currentTz) set.add(currentTz)
  return Array.from(set)
}

export function formatYm(year: number, month: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`
}

export function formatYmd(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

export function getTodayYmdInTz(timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date())
  const year = parts.find((p) => p.type === "year")?.value ?? "2026"
  const month = parts.find((p) => p.type === "month")?.value ?? "01"
  const day = parts.find((p) => p.type === "day")?.value ?? "01"
  return `${year}-${month}-${day}`
}

export function formatDateLong(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone,
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short"
  }).format(new Date(iso))
}

export function formatYmdLabel(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number)
  if (!y || !m || !d) return ymd
  const date = new Date(Date.UTC(y, m - 1, d, 12, 0, 0))
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "UTC",
    month: "long",
    day: "numeric",
    weekday: "short"
  }).format(date)
}

export function formatMonthHeading(year: number, month: number): string {
  return `${year}年 ${month}月`
}

export function formatTime(iso: string, timeZone: string, use24h: boolean): string {
  return new Intl.DateTimeFormat(use24h ? "ja-JP" : "en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: !use24h
  }).format(new Date(iso))
}

export function formatTimeRange(
  startIso: string,
  endIso: string,
  timeZone: string,
  use24h: boolean
): string {
  return `${formatTime(startIso, timeZone, use24h)} – ${formatTime(endIso, timeZone, use24h)}`
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;")
}

function toIcsUtcStamp(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z")
}

export function buildIcsContent(booking: BookingDetail): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//LunaCal//Scheduling//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${booking.uid}@lunacal`,
    `DTSTAMP:${toIcsUtcStamp(booking.createdAt)}`,
    `DTSTART:${toIcsUtcStamp(booking.startAt)}`,
    `DTEND:${toIcsUtcStamp(booking.endAt)}`,
    `SUMMARY:${escapeIcsText(`${booking.eventTitle} (${booking.hostName} / ${booking.attendeeName})`)}`,
    `LOCATION:${escapeIcsText(
      booking.eventLocation || (booking.eventLocationType === "google_meet" ? "Google Meet" : "Online")
    )}`,
    `DESCRIPTION:${escapeIcsText(
      [
        `ホスト: ${booking.hostName}`,
        `予約者: ${booking.attendeeName} (${booking.attendeeEmail})`,
        booking.notes ? `メモ: ${booking.notes}` : ""
      ]
        .filter(Boolean)
        .join("\n")
    )}`,
    `STATUS:${booking.status === "cancelled" ? "CANCELLED" : "CONFIRMED"}`,
    "END:VEVENT",
    "END:VCALENDAR"
  ]
  return `${lines.join("\r\n")}\r\n`
}

export function downloadIcsFile(booking: BookingDetail): void {
  const content = buildIcsContent(booking)
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = `lunacal-${booking.uid}.ics`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
