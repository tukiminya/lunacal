import { Schema } from "effect"

export const HostProfile = Schema.Struct({
  name: Schema.String,
  bio: Schema.String,
  timezone: Schema.String,
  avatarUrl: Schema.NullOr(Schema.String)
})
export type HostProfile = typeof HostProfile.Type

export const HostSettings = Schema.Struct({
  name: Schema.String,
  bio: Schema.String,
  timezone: Schema.String,
  avatarUrl: Schema.NullOr(Schema.String),
  updatedAt: Schema.String
})
export type HostSettings = typeof HostSettings.Type

export const UpdateHostSettingsPayload = Schema.Struct({
  name: Schema.String,
  bio: Schema.String,
  timezone: Schema.String
})
export type UpdateHostSettingsPayload = typeof UpdateHostSettingsPayload.Type

export const LocationType = Schema.Literals(["google_meet", "url", "plain_text"])
export type LocationType = typeof LocationType.Type

export const EventType = Schema.Struct({
  id: Schema.String,
  slug: Schema.String,
  title: Schema.String,
  description: Schema.String,
  durationMinutes: Schema.Number,
  durationOptions: Schema.Array(Schema.Number),
  slotIntervalMinutes: Schema.Number,
  bufferBeforeMinutes: Schema.Number,
  bufferAfterMinutes: Schema.Number,
  minNoticeMinutes: Schema.Number,
  maxDaysAhead: Schema.Number,
  locationType: LocationType,
  location: Schema.String,
  color: Schema.String,
  allowWeekends: Schema.Boolean,
  requiresApproval: Schema.Boolean,
  availabilityScheduleId: Schema.String,
  isActive: Schema.Boolean,
  createdAt: Schema.String,
  updatedAt: Schema.String
})
export type EventType = typeof EventType.Type

export const CreateEventTypePayload = Schema.Struct({
  slug: Schema.String,
  title: Schema.String,
  description: Schema.String,
  durationMinutes: Schema.Number,
  durationOptions: Schema.Array(Schema.Number),
  slotIntervalMinutes: Schema.Number,
  bufferBeforeMinutes: Schema.Number,
  bufferAfterMinutes: Schema.Number,
  minNoticeMinutes: Schema.Number,
  maxDaysAhead: Schema.Number,
  locationType: LocationType,
  location: Schema.String,
  color: Schema.String,
  allowWeekends: Schema.Boolean,
  requiresApproval: Schema.Boolean,
  availabilityScheduleId: Schema.optional(Schema.String),
  isActive: Schema.Boolean
})
export type CreateEventTypePayload = typeof CreateEventTypePayload.Type

export const UpdateEventTypePayload = Schema.Struct({
  slug: Schema.optional(Schema.String),
  title: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  durationMinutes: Schema.optional(Schema.Number),
  durationOptions: Schema.optional(Schema.Array(Schema.Number)),
  slotIntervalMinutes: Schema.optional(Schema.Number),
  bufferBeforeMinutes: Schema.optional(Schema.Number),
  bufferAfterMinutes: Schema.optional(Schema.Number),
  minNoticeMinutes: Schema.optional(Schema.Number),
  maxDaysAhead: Schema.optional(Schema.Number),
  locationType: Schema.optional(LocationType),
  location: Schema.optional(Schema.String),
  color: Schema.optional(Schema.String),
  allowWeekends: Schema.optional(Schema.Boolean),
  requiresApproval: Schema.optional(Schema.Boolean),
  availabilityScheduleId: Schema.optional(Schema.String),
  isActive: Schema.optional(Schema.Boolean)
})
export type UpdateEventTypePayload = typeof UpdateEventTypePayload.Type

export const AvailabilityRule = Schema.Struct({
  id: Schema.String,
  dayOfWeek: Schema.Number,
  startTime: Schema.String,
  endTime: Schema.String
})
export type AvailabilityRule = typeof AvailabilityRule.Type

export const AvailabilityRuleInput = Schema.Struct({
  dayOfWeek: Schema.Number,
  startTime: Schema.String,
  endTime: Schema.String
})
export type AvailabilityRuleInput = typeof AvailabilityRuleInput.Type

export const DateOverride = Schema.Struct({
  id: Schema.String,
  date: Schema.String,
  isUnavailable: Schema.Boolean,
  startTime: Schema.NullOr(Schema.String),
  endTime: Schema.NullOr(Schema.String),
  reason: Schema.String
})
export type DateOverride = typeof DateOverride.Type

export const UpsertDateOverridePayload = Schema.Struct({
  date: Schema.String,
  isUnavailable: Schema.Boolean,
  startTime: Schema.NullOr(Schema.String),
  endTime: Schema.NullOr(Schema.String),
  reason: Schema.String
})
export type UpsertDateOverridePayload = typeof UpsertDateOverridePayload.Type

export const AvailabilityScheduleItem = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  isDefault: Schema.Boolean,
  rules: Schema.Array(AvailabilityRule),
  createdAt: Schema.String,
  updatedAt: Schema.String
})
export type AvailabilityScheduleItem = typeof AvailabilityScheduleItem.Type

export const CreateAvailabilitySchedulePayload = Schema.Struct({
  name: Schema.String,
  isDefault: Schema.optional(Schema.Boolean),
  rules: Schema.optional(Schema.Array(AvailabilityRuleInput))
})
export type CreateAvailabilitySchedulePayload = typeof CreateAvailabilitySchedulePayload.Type

export const UpdateAvailabilitySchedulePayload = Schema.Struct({
  name: Schema.optional(Schema.String),
  isDefault: Schema.optional(Schema.Boolean)
})
export type UpdateAvailabilitySchedulePayload = typeof UpdateAvailabilitySchedulePayload.Type

export const AvailabilitySchedule = Schema.Struct({
  timezone: Schema.String,
  schedules: Schema.Array(AvailabilityScheduleItem),
  overrides: Schema.Array(DateOverride)
})
export type AvailabilitySchedule = typeof AvailabilitySchedule.Type

export const TimeSlot = Schema.Struct({
  startAt: Schema.String,
  endAt: Schema.String
})
export type TimeSlot = typeof TimeSlot.Type

export const PublicProfileResponse = Schema.Struct({
  host: HostProfile,
  eventTypes: Schema.Array(EventType)
})
export type PublicProfileResponse = typeof PublicProfileResponse.Type

export const PublicEventTypeResponse = Schema.Struct({
  host: HostProfile,
  eventType: EventType,
  turnstileSiteKey: Schema.NullOr(Schema.String)
})
export type PublicEventTypeResponse = typeof PublicEventTypeResponse.Type

export const AvailableDatesResponse = Schema.Struct({
  month: Schema.String,
  timezone: Schema.String,
  hostTimezone: Schema.String,
  availableDates: Schema.Array(Schema.String)
})
export type AvailableDatesResponse = typeof AvailableDatesResponse.Type

export const SlotsResponse = Schema.Struct({
  date: Schema.String,
  timezone: Schema.String,
  hostTimezone: Schema.String,
  slots: Schema.Array(TimeSlot)
})
export type SlotsResponse = typeof SlotsResponse.Type

export const RecommendedSlot = Schema.Struct({
  startAt: Schema.String,
  reason: Schema.String
})
export type RecommendedSlot = typeof RecommendedSlot.Type

export const RecommendedSlotsResponse = Schema.Struct({
  enabled: Schema.Boolean,
  recommendations: Schema.Array(RecommendedSlot)
})
export type RecommendedSlotsResponse = typeof RecommendedSlotsResponse.Type

export const BookingStatus = Schema.Literals([
  "pending",
  "confirmed",
  "reschedule_requested",
  "cancelled"
])
export type BookingStatus = typeof BookingStatus.Type

export const CancelledBy = Schema.Literals(["attendee", "host"])
export type CancelledBy = typeof CancelledBy.Type

export const BookingDetail = Schema.Struct({
  id: Schema.String,
  uid: Schema.String,
  eventTypeId: Schema.String,
  eventTypeSlug: Schema.String,
  eventRequiresApproval: Schema.Boolean,
  eventTitle: Schema.String,
  eventDurationMinutes: Schema.Number,
  eventLocationType: LocationType,
  eventLocation: Schema.String,
  hostName: Schema.String,
  hostTimezone: Schema.String,
  attendeeName: Schema.String,
  attendeeEmail: Schema.String,
  attendeeTimezone: Schema.String,
  notes: Schema.String,
  startAt: Schema.String,
  endAt: Schema.String,
  status: BookingStatus,
  cancelReason: Schema.NullOr(Schema.String),
  cancelledBy: Schema.NullOr(CancelledBy),
  rescheduleReason: Schema.NullOr(Schema.String),
  approvedAt: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  updatedAt: Schema.String
})
export type BookingDetail = typeof BookingDetail.Type

export const CreateBookingPayload = Schema.Struct({
  eventTypeSlug: Schema.String,
  startAt: Schema.String,
  durationMinutes: Schema.optional(Schema.Number),
  attendeeName: Schema.String,
  attendeeEmail: Schema.String,
  attendeeTimezone: Schema.String,
  notes: Schema.String,
  turnstileToken: Schema.optional(Schema.String)
})
export type CreateBookingPayload = typeof CreateBookingPayload.Type

export const CancelBookingPayload = Schema.Struct({
  reason: Schema.String
})
export type CancelBookingPayload = typeof CancelBookingPayload.Type

export const RequestReschedulePayload = Schema.Struct({
  reason: Schema.String
})
export type RequestReschedulePayload = typeof RequestReschedulePayload.Type

export const RescheduleBookingPayload = Schema.Struct({
  startAt: Schema.String,
  attendeeTimezone: Schema.String
})
export type RescheduleBookingPayload = typeof RescheduleBookingPayload.Type

export const BookingFilter = Schema.Literals([
  "upcoming",
  "pending",
  "reschedule_requested",
  "past",
  "cancelled",
  "all"
])
export type BookingFilter = typeof BookingFilter.Type

export const AdminSession = Schema.Struct({
  email: Schema.String,
  sub: Schema.String,
  authMode: Schema.Literals(["cloudflare-access", "dev-bypass"])
})
export type AdminSession = typeof AdminSession.Type

export const DeletedResponse = Schema.Struct({
  deleted: Schema.Boolean
})
export type DeletedResponse = typeof DeletedResponse.Type

export const GoogleCalendarItem = Schema.Struct({
  id: Schema.String,
  accountId: Schema.String,
  calendarId: Schema.String,
  summary: Schema.String,
  isPrimary: Schema.Boolean,
  accessRole: Schema.String,
  backgroundColor: Schema.String,
  checkConflicts: Schema.Boolean
})
export type GoogleCalendarItem = typeof GoogleCalendarItem.Type

export const GoogleCalendarAccount = Schema.Struct({
  id: Schema.String,
  email: Schema.String,
  displayName: Schema.String,
  isWriteTarget: Schema.Boolean,
  writeCalendarId: Schema.String,
  createdAt: Schema.String,
  updatedAt: Schema.String,
  calendars: Schema.Array(GoogleCalendarItem)
})
export type GoogleCalendarAccount = typeof GoogleCalendarAccount.Type

export const GoogleCalendarsOverviewResponse = Schema.Struct({
  configured: Schema.Boolean,
  redirectUriHint: Schema.String,
  accounts: Schema.Array(GoogleCalendarAccount)
})
export type GoogleCalendarsOverviewResponse = typeof GoogleCalendarsOverviewResponse.Type

export const GoogleAuthUrlResponse = Schema.Struct({
  url: Schema.String
})
export type GoogleAuthUrlResponse = typeof GoogleAuthUrlResponse.Type

export const UpdateGoogleAccountPayload = Schema.Struct({
  isWriteTarget: Schema.optional(Schema.Boolean),
  writeCalendarId: Schema.optional(Schema.String)
})
export type UpdateGoogleAccountPayload = typeof UpdateGoogleAccountPayload.Type

export const UpdateGoogleCalendarPayload = Schema.Struct({
  checkConflicts: Schema.Boolean
})
export type UpdateGoogleCalendarPayload = typeof UpdateGoogleCalendarPayload.Type
