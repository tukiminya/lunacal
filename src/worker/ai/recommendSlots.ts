import type { RecommendedSlot, RecommendedSlotsResponse, TimeSlot } from "../../shared/schemas.ts"
import type { ExistingBookingInterval } from "../domain/slots.ts"

export const WORKERS_AI_RECOMMENDATION_MODEL = "@cf/meta/llama-3.1-8b-instruct-fp8" as const
const MAX_RECOMMENDATIONS = 3
const MAX_CANDIDATE_SLOTS_FOR_PROMPT = 32

export interface RecommendSlotsInput {
  readonly ai: Ai | undefined
  readonly googleCalendarConnected: boolean
  readonly googleBusyIntervals: ReadonlyArray<ExistingBookingInterval>
  readonly unblockedSlots: ReadonlyArray<TimeSlot>
  readonly availableSlots: ReadonlyArray<TimeSlot>
  readonly hostTimezone: string
  readonly durationMinutes: number
}

/**
 * Filters Google Calendar busy intervals to only those that intersect or touch
 * the day's bookable availability window (represented by unblockedSlots).
 */
export function filterRelevantGoogleBusy(
  googleBusyIntervals: ReadonlyArray<ExistingBookingInterval>,
  unblockedSlots: ReadonlyArray<TimeSlot>
): ReadonlyArray<ExistingBookingInterval> {
  if (googleBusyIntervals.length === 0 || unblockedSlots.length === 0) {
    return []
  }

  let windowStartMs = Number.POSITIVE_INFINITY
  let windowEndMs = Number.NEGATIVE_INFINITY
  for (const slot of unblockedSlots) {
    const s = Date.parse(slot.startAt)
    const e = Date.parse(slot.endAt)
    if (s < windowStartMs) windowStartMs = s
    if (e > windowEndMs) windowEndMs = e
  }

  if (!Number.isFinite(windowStartMs) || !Number.isFinite(windowEndMs)) {
    return []
  }

  return googleBusyIntervals.filter((b) => {
    const startMs = Date.parse(b.startAt)
    const endMs = Date.parse(b.endAt)
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) return false
    return endMs >= windowStartMs && startMs <= windowEndMs
  })
}

function formatHmInTz(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(new Date(iso))
}

function parseAiJsonResponse(raw: unknown): Array<{ startAt?: unknown; reason?: unknown }> {
  let payload: unknown = raw
  if (typeof raw === "object" && raw !== null && "response" in raw) {
    payload = (raw as { response?: unknown }).response
  }

  if (typeof payload === "string") {
    const trimmed = payload.trim()
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
    const candidate = fenced ? fenced[1]!.trim() : trimmed
    try {
      payload = JSON.parse(candidate)
    } catch {
      const startIdx = candidate.indexOf("{")
      const endIdx = candidate.lastIndexOf("}")
      if (startIdx >= 0 && endIdx > startIdx) {
        try {
          payload = JSON.parse(candidate.slice(startIdx, endIdx + 1))
        } catch {
          return []
        }
      } else {
        return []
      }
    }
  }

  if (
    typeof payload === "object" &&
    payload !== null &&
    "recommendations" in payload &&
    Array.isArray((payload as { recommendations?: unknown }).recommendations)
  ) {
    return (payload as { recommendations: Array<{ startAt?: unknown; reason?: unknown }> })
      .recommendations
  }

  if (Array.isArray(payload)) {
    return payload as Array<{ startAt?: unknown; reason?: unknown }>
  }

  return []
}

/**
 * Recommends optimal booking time slots via Cloudflare Workers AI based on surrounding
 * Google Calendar busy intervals.
 *
 * Strictly does NOT invoke Workers AI if:
 * - Workers AI binding is absent
 * - Google Calendar is not connected
 * - There are no bookable slots
 * - There are no Google Calendar events within/touching the bookable time window
 */
export async function recommendSlotsWithAi(
  input: RecommendSlotsInput
): Promise<RecommendedSlotsResponse> {
  if (!input.ai || !input.googleCalendarConnected || input.availableSlots.length === 0) {
    return { enabled: false, recommendations: [] }
  }

  const relevantBusy = filterRelevantGoogleBusy(input.googleBusyIntervals, input.unblockedSlots)
  if (relevantBusy.length === 0) {
    return { enabled: false, recommendations: [] }
  }

  const candidateSlots = input.availableSlots.slice(0, MAX_CANDIDATE_SLOTS_FOR_PROMPT)
  const validStartSet = new Set(candidateSlots.map((s) => s.startAt))

  const busySummary = relevantBusy.map((b) => ({
    start: formatHmInTz(b.startAt, input.hostTimezone),
    end: formatHmInTz(b.endAt, input.hostTimezone)
  }))

  const slotSummary = candidateSlots.map((s) => ({
    startAt: s.startAt,
    localRange: `${formatHmInTz(s.startAt, input.hostTimezone)}-${formatHmInTz(s.endAt, input.hostTimezone)}`
  }))

  const systemPrompt = [
    "You are a scheduling assistant that selects 1 to 3 optimal meeting time slots from candidate slots based on existing anonymized busy blocks in the host's calendar.",
    "Criteria:",
    "1. Prefer slots neatly grouped near existing busy blocks with comfortable breathing room (15-30 min) rather than splitting large uninterrupted focus blocks in half.",
    "2. Avoid awkward cramped gaps right between back-to-back busy blocks.",
    "3. Return ONLY startAt values that exist verbatim in the provided candidate slots.",
    "4. Write each reason in concise natural Japanese (<= 40 characters) without mentioning or guessing any private event details.",
    'Return JSON strictly matching {"recommendations":[{"startAt":"...","reason":"..."}]}.'
  ].join("\n")

  const userPrompt = JSON.stringify({
    hostTimezone: input.hostTimezone,
    meetingDurationMinutes: input.durationMinutes,
    existingBusyBlocks: busySummary,
    candidateSlots: slotSummary
  })

  try {
    const rawOutput = await input.ai.run(WORKERS_AI_RECOMMENDATION_MODEL, {
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt }
      ],
      temperature: 0.2,
      max_tokens: 400,
      response_format: {
        type: "json_schema",
        json_schema: {
          type: "object",
          properties: {
            recommendations: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  startAt: { type: "string" },
                  reason: { type: "string" }
                },
                required: ["startAt", "reason"]
              }
            }
          },
          required: ["recommendations"]
        }
      }
    })

    const parsedItems = parseAiJsonResponse(rawOutput)
    const seen = new Set<string>()
    const recommendations: Array<RecommendedSlot> = []

    for (const item of parsedItems) {
      if (typeof item.startAt !== "string" || !validStartSet.has(item.startAt)) continue
      if (seen.has(item.startAt)) continue
      seen.add(item.startAt)

      const reason =
        typeof item.reason === "string" && item.reason.trim().length > 0
          ? item.reason.trim().slice(0, 60)
          : "前後の予定とバランス良く調整しやすい時間帯です"

      recommendations.push({
        startAt: item.startAt,
        reason
      })
      if (recommendations.length >= MAX_RECOMMENDATIONS) break
    }

    if (recommendations.length === 0) {
      return { enabled: false, recommendations: [] }
    }

    return {
      enabled: true,
      recommendations
    }
  } catch (err) {
    console.error(
      "[lunacal] Workers AI recommendation error:",
      err instanceof Error ? err.message : String(err)
    )
    return { enabled: false, recommendations: [] }
  }
}
