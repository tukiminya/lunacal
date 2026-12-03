import type { LocationType } from "../../../../shared/schemas.ts"

export const COLOR_PRESETS = ["#18181b", "#2563eb", "#059669", "#7c3aed", "#ea580c", "#db2777"]
export const DURATION_PRESETS = [15, 30, 45, 60, 90, 120] as const

export interface EventTypeFormState {
  title: string
  slug: string
  description: string
  durationMinutes: number
  durationOptions: Array<number>
  slotIntervalMinutes: number
  bufferBeforeMinutes: number
  bufferAfterMinutes: number
  minNoticeMinutes: number
  maxDaysAhead: number
  locationType: LocationType
  location: string
  color: string
  allowWeekends: boolean
  requiresApproval: boolean
  availabilityScheduleId: string
  isActive: boolean
}

export const DEFAULT_EVENT_TYPE_FORM: EventTypeFormState = {
  title: "",
  slug: "",
  description: "",
  durationMinutes: 30,
  durationOptions: [],
  slotIntervalMinutes: 15,
  bufferBeforeMinutes: 0,
  bufferAfterMinutes: 10,
  minNoticeMinutes: 60,
  maxDaysAhead: 60,
  locationType: "google_meet",
  location: "",
  color: "#18181b",
  allowWeekends: false,
  requiresApproval: false,
  availabilityScheduleId: "sched_default",
  isActive: true
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}
