import { describe, expect, it } from "vitest"
import {
  formatDurationBadge,
  normalizeDurationOptions,
  parseDurationOptionsJson,
  resolveEffectiveDuration
} from "./duration.ts"

describe("normalizeDurationOptions", () => {
  it("deduplicates and sorts valid options", () => {
    expect(normalizeDurationOptions([60, 15, 30, 30])).toEqual({
      ok: true,
      options: [15, 30, 60]
    })
  })

  it("normalizes empty or single option to empty array", () => {
    expect(normalizeDurationOptions([])).toEqual({ ok: true, options: [] })
    expect(normalizeDurationOptions([30])).toEqual({ ok: true, options: [] })
  })

  it("rejects out-of-range, non-integer, or too many options", () => {
    expect(normalizeDurationOptions([3, 30]).ok).toBe(false)
    expect(normalizeDurationOptions([30, 600]).ok).toBe(false)
    expect(normalizeDurationOptions([15.5, 30]).ok).toBe(false)
    expect(normalizeDurationOptions([10, 15, 20, 25, 30, 45, 60, 90, 120]).ok).toBe(false)
  })
})

describe("parseDurationOptionsJson", () => {
  it("parses valid JSON array and ignores invalid input", () => {
    expect(parseDurationOptionsJson("[60, 15, 30]")).toEqual([15, 30, 60])
    expect(parseDurationOptionsJson("[]")).toEqual([])
    expect(parseDurationOptionsJson("[30]")).toEqual([])
    expect(parseDurationOptionsJson("invalid")).toEqual([])
    expect(parseDurationOptionsJson(null)).toEqual([])
  })
})

describe("resolveEffectiveDuration", () => {
  it("resolves default or selected option for dynamic duration event types", () => {
    const et = { durationMinutes: 30, durationOptions: [15, 30, 60] }
    expect(resolveEffectiveDuration(et, undefined)).toEqual({ ok: true, durationMinutes: 30 })
    expect(resolveEffectiveDuration(et, "60")).toEqual({ ok: true, durationMinutes: 60 })
    expect(resolveEffectiveDuration(et, 15)).toEqual({ ok: true, durationMinutes: 15 })
    expect(resolveEffectiveDuration(et, 45).ok).toBe(false)
    expect(resolveEffectiveDuration(et, "abc").ok).toBe(false)
  })

  it("enforces fixed duration when durationOptions is empty", () => {
    const et = { durationMinutes: 30, durationOptions: [] }
    expect(resolveEffectiveDuration(et, undefined)).toEqual({ ok: true, durationMinutes: 30 })
    expect(resolveEffectiveDuration(et, "30")).toEqual({ ok: true, durationMinutes: 30 })
    expect(resolveEffectiveDuration(et, "60").ok).toBe(false)
  })
})

describe("formatDurationBadge", () => {
  it("formats fixed, short dynamic, and long dynamic duration lists", () => {
    expect(formatDurationBadge(30, [])).toBe("30分")
    expect(formatDurationBadge(30, [15, 30, 60])).toBe("15 / 30 / 60分")
    expect(formatDurationBadge(30, [15, 30, 45, 60, 90])).toBe("15〜90分")
  })
})
