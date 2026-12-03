import { parseHttpUrl } from "../../shared/location.ts"
import type { AvailabilityRuleInput, LocationType } from "../../shared/schemas.ts"
import { parseHm } from "../domain/timezone.ts"

export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const COLOR_REGEX = /^#[0-9a-fA-F]{6}$/

export const DEFAULT_WEEKDAY_RULES: ReadonlyArray<AvailabilityRuleInput> = [
  { dayOfWeek: 1, startTime: "09:00", endTime: "18:00" },
  { dayOfWeek: 2, startTime: "09:00", endTime: "18:00" },
  { dayOfWeek: 3, startTime: "09:00", endTime: "18:00" },
  { dayOfWeek: 4, startTime: "09:00", endTime: "18:00" },
  { dayOfWeek: 5, startTime: "09:00", endTime: "18:00" }
]

export function normalizeAndValidateLocation(
  locationType: LocationType,
  rawLocation: string
):
  | { readonly ok: true; readonly location: string }
  | { readonly ok: false; readonly message: string } {
  const trimmed = rawLocation.trim()
  if (locationType === "google_meet") {
    return { ok: true, location: "" }
  }
  if (locationType === "url") {
    const parsed = parseHttpUrl(trimmed)
    if (!parsed || trimmed.length > 1000) {
      return {
        ok: false,
        message: "会議 URL は有効な http:// または https:// URL を入力してください。"
      }
    }
    return { ok: true, location: parsed.toString() }
  }
  if (trimmed.length > 500) {
    return { ok: false, message: "場所は500文字以内で入力してください。" }
  }
  return { ok: true, location: trimmed }
}

export function validateEventTypeNumbers(input: {
  readonly durationMinutes: number
  readonly slotIntervalMinutes: number
  readonly bufferBeforeMinutes: number
  readonly bufferAfterMinutes: number
  readonly minNoticeMinutes: number
  readonly maxDaysAhead: number
}): string | null {
  if (!Number.isInteger(input.durationMinutes) || input.durationMinutes < 5 || input.durationMinutes > 480) {
    return "所要時間は5〜480分の整数で指定してください。"
  }
  if (
    !Number.isInteger(input.slotIntervalMinutes) ||
    input.slotIntervalMinutes < 5 ||
    input.slotIntervalMinutes > 240
  ) {
    return "開始間隔は5〜240分の整数で指定してください。"
  }
  if (
    !Number.isInteger(input.bufferBeforeMinutes) ||
    input.bufferBeforeMinutes < 0 ||
    input.bufferBeforeMinutes > 240
  ) {
    return "前バッファは0〜240分の整数で指定してください。"
  }
  if (
    !Number.isInteger(input.bufferAfterMinutes) ||
    input.bufferAfterMinutes < 0 ||
    input.bufferAfterMinutes > 240
  ) {
    return "後バッファは0〜240分の整数で指定してください。"
  }
  if (
    !Number.isInteger(input.minNoticeMinutes) ||
    input.minNoticeMinutes < 0 ||
    input.minNoticeMinutes > 43200
  ) {
    return "最短受付時間は0〜43200分の整数で指定してください。"
  }
  if (!Number.isInteger(input.maxDaysAhead) || input.maxDaysAhead < 1 || input.maxDaysAhead > 365) {
    return "受付期間は1〜365日の整数で指定してください。"
  }
  return null
}

export function validateAvailabilityRules(
  rules: ReadonlyArray<AvailabilityRuleInput>
): string | null {
  for (const rule of rules) {
    if (!Number.isInteger(rule.dayOfWeek) || rule.dayOfWeek < 0 || rule.dayOfWeek > 6) {
      return "曜日は0(日)〜6(土)の範囲で指定してください。"
    }
    const startMin = parseHm(rule.startTime)
    const endMin = parseHm(rule.endTime)
    if (startMin === null || endMin === null || endMin <= startMin) {
      return `時間帯 (${rule.startTime} - ${rule.endTime}) が不正です。開始時刻は終了時刻より前にしてください。`
    }
  }
  return null
}
