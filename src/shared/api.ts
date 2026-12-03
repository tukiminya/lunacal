import { Context, Schema } from "effect"
import {
  HttpApi,
  HttpApiEndpoint,
  HttpApiGroup,
  HttpApiMiddleware,
  HttpApiSchema
} from "effect/http-api"
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  InternalError,
  NotFoundError,
  UnauthorizedError
} from "./errors.ts"
import {
  AdminSession,
  AvailabilityRule,
  AvailabilityRuleInput,
  AvailabilitySchedule,
  AvailabilityScheduleItem,
  AvailableDatesResponse,
  BookingDetail,
  BookingFilter,
  CancelBookingPayload,
  CreateAvailabilitySchedulePayload,
  CreateBookingPayload,
  CreateEventTypePayload,
  DateOverride,
  DeletedResponse,
  EventType,
  GoogleAuthUrlResponse,
  GoogleCalendarAccount,
  GoogleCalendarItem,
  GoogleCalendarsOverviewResponse,
  HostSettings,
  PublicEventTypeResponse,
  PublicProfileResponse,
  RecommendedSlotsResponse,
  RequestReschedulePayload,
  RescheduleBookingPayload,
  SlotsResponse,
  UpdateAvailabilitySchedulePayload,
  UpdateEventTypePayload,
  UpdateGoogleAccountPayload,
  UpdateGoogleCalendarPayload,
  UpdateHostSettingsPayload,
  UpsertDateOverridePayload
} from "./schemas.ts"

export class AdminIdentity extends Context.Service<AdminIdentity, AdminSession>()(
  "lunacal/AdminIdentity"
) {}

export class CloudflareAccessMiddleware extends HttpApiMiddleware.Service<
  CloudflareAccessMiddleware,
  { provides: AdminIdentity }
>()("lunacal/CloudflareAccessMiddleware", {
  error: [UnauthorizedError, ForbiddenError]
}) {}

const PublicGroup = HttpApiGroup.make("public")
  .add(
    HttpApiEndpoint.get("getProfile", "/public/profile", {
      success: PublicProfileResponse,
      error: [InternalError]
    }),
    HttpApiEndpoint.get("getEventType", "/public/event-types/:slug", {
      params: { slug: Schema.String },
      success: PublicEventTypeResponse,
      error: [NotFoundError, InternalError]
    }),
    HttpApiEndpoint.get("getAvailableDates", "/public/event-types/:slug/available-dates", {
      params: { slug: Schema.String },
      query: {
        month: Schema.String,
        timezone: Schema.String,
        duration: Schema.optional(Schema.String)
      },
      success: AvailableDatesResponse,
      error: [BadRequestError, NotFoundError, InternalError]
    }),
    HttpApiEndpoint.get("getSlots", "/public/event-types/:slug/slots", {
      params: { slug: Schema.String },
      query: {
        date: Schema.String,
        timezone: Schema.String,
        duration: Schema.optional(Schema.String)
      },
      success: SlotsResponse,
      error: [BadRequestError, NotFoundError, InternalError]
    }),
    HttpApiEndpoint.get("getRecommendedSlots", "/public/event-types/:slug/recommended-slots", {
      params: { slug: Schema.String },
      query: {
        date: Schema.String,
        timezone: Schema.String,
        duration: Schema.optional(Schema.String)
      },
      success: RecommendedSlotsResponse,
      error: [BadRequestError, NotFoundError, InternalError]
    }),
    HttpApiEndpoint.post("createBooking", "/public/bookings", {
      payload: CreateBookingPayload,
      success: BookingDetail.pipe(HttpApiSchema.status(201)),
      error: [BadRequestError, NotFoundError, ConflictError, InternalError]
    }),
    HttpApiEndpoint.get("getBooking", "/public/bookings/:uid", {
      params: { uid: Schema.String },
      success: BookingDetail,
      error: [NotFoundError, InternalError]
    }),
    HttpApiEndpoint.post("cancelBooking", "/public/bookings/:uid/cancel", {
      params: { uid: Schema.String },
      payload: CancelBookingPayload,
      success: BookingDetail,
      error: [BadRequestError, NotFoundError, ConflictError, InternalError]
    }),
    HttpApiEndpoint.post("rescheduleBooking", "/public/bookings/:uid/reschedule", {
      params: { uid: Schema.String },
      payload: RescheduleBookingPayload,
      success: BookingDetail,
      error: [BadRequestError, NotFoundError, ConflictError, InternalError]
    })
  )

const AdminGroup = HttpApiGroup.make("admin")
  .add(
    HttpApiEndpoint.get("getMe", "/admin/me", {
      success: AdminSession
    }),
    HttpApiEndpoint.get("getSettings", "/admin/settings", {
      success: HostSettings,
      error: [InternalError]
    }),
    HttpApiEndpoint.put("updateSettings", "/admin/settings", {
      payload: UpdateHostSettingsPayload,
      success: HostSettings,
      error: [BadRequestError, InternalError]
    }),
    HttpApiEndpoint.delete("deleteAvatar", "/admin/settings/avatar", {
      success: HostSettings,
      error: [InternalError]
    }),
    HttpApiEndpoint.get("listEventTypes", "/admin/event-types", {
      success: Schema.Array(EventType),
      error: [InternalError]
    }),
    HttpApiEndpoint.post("createEventType", "/admin/event-types", {
      payload: CreateEventTypePayload,
      success: EventType.pipe(HttpApiSchema.status(201)),
      error: [BadRequestError, ConflictError, InternalError]
    }),
    HttpApiEndpoint.patch("updateEventType", "/admin/event-types/:id", {
      params: { id: Schema.String },
      payload: UpdateEventTypePayload,
      success: EventType,
      error: [BadRequestError, NotFoundError, ConflictError, InternalError]
    }),
    HttpApiEndpoint.delete("deleteEventType", "/admin/event-types/:id", {
      params: { id: Schema.String },
      success: DeletedResponse,
      error: [NotFoundError, ConflictError, InternalError]
    }),
    HttpApiEndpoint.get("getAvailability", "/admin/availability", {
      success: AvailabilitySchedule,
      error: [InternalError]
    }),
    HttpApiEndpoint.post("createAvailabilitySchedule", "/admin/availability/schedules", {
      payload: CreateAvailabilitySchedulePayload,
      success: AvailabilityScheduleItem.pipe(HttpApiSchema.status(201)),
      error: [BadRequestError, InternalError]
    }),
    HttpApiEndpoint.patch("updateAvailabilitySchedule", "/admin/availability/schedules/:id", {
      params: { id: Schema.String },
      payload: UpdateAvailabilitySchedulePayload,
      success: AvailabilityScheduleItem,
      error: [BadRequestError, NotFoundError, InternalError]
    }),
    HttpApiEndpoint.delete("deleteAvailabilitySchedule", "/admin/availability/schedules/:id", {
      params: { id: Schema.String },
      success: DeletedResponse,
      error: [NotFoundError, ConflictError, InternalError]
    }),
    HttpApiEndpoint.put("replaceScheduleRules", "/admin/availability/schedules/:id/rules", {
      params: { id: Schema.String },
      payload: Schema.Struct({
        rules: Schema.Array(AvailabilityRuleInput)
      }),
      success: Schema.Array(AvailabilityRule),
      error: [BadRequestError, NotFoundError, InternalError]
    }),
    HttpApiEndpoint.put("upsertDateOverride", "/admin/availability/overrides", {
      payload: UpsertDateOverridePayload,
      success: DateOverride,
      error: [BadRequestError, InternalError]
    }),
    HttpApiEndpoint.delete("deleteDateOverride", "/admin/availability/overrides/:id", {
      params: { id: Schema.String },
      success: DeletedResponse,
      error: [NotFoundError, InternalError]
    }),
    HttpApiEndpoint.get("listBookings", "/admin/bookings", {
      query: {
        filter: Schema.optional(BookingFilter)
      },
      success: Schema.Array(BookingDetail),
      error: [InternalError]
    }),
    HttpApiEndpoint.post("cancelBooking", "/admin/bookings/:id/cancel", {
      params: { id: Schema.String },
      payload: CancelBookingPayload,
      success: BookingDetail,
      error: [BadRequestError, NotFoundError, ConflictError, InternalError]
    }),
    HttpApiEndpoint.post("approveBooking", "/admin/bookings/:id/approve", {
      params: { id: Schema.String },
      success: BookingDetail,
      error: [NotFoundError, ConflictError, InternalError]
    }),
    HttpApiEndpoint.post("requestRescheduleBooking", "/admin/bookings/:id/request-reschedule", {
      params: { id: Schema.String },
      payload: RequestReschedulePayload,
      success: BookingDetail,
      error: [BadRequestError, NotFoundError, ConflictError, InternalError]
    }),
    HttpApiEndpoint.get("listGoogleAccounts", "/admin/google/accounts", {
      success: GoogleCalendarsOverviewResponse,
      error: [InternalError]
    }),
    HttpApiEndpoint.post("createGoogleAuthUrl", "/admin/google/auth-url", {
      success: GoogleAuthUrlResponse,
      error: [BadRequestError, InternalError]
    }),
    HttpApiEndpoint.post("syncGoogleAccount", "/admin/google/accounts/:id/sync", {
      params: { id: Schema.String },
      success: GoogleCalendarAccount,
      error: [BadRequestError, NotFoundError, InternalError]
    }),
    HttpApiEndpoint.patch("updateGoogleAccount", "/admin/google/accounts/:id", {
      params: { id: Schema.String },
      payload: UpdateGoogleAccountPayload,
      success: GoogleCalendarAccount,
      error: [BadRequestError, NotFoundError, InternalError]
    }),
    HttpApiEndpoint.delete("disconnectGoogleAccount", "/admin/google/accounts/:id", {
      params: { id: Schema.String },
      success: DeletedResponse,
      error: [NotFoundError, InternalError]
    }),
    HttpApiEndpoint.patch("updateGoogleCalendar", "/admin/google/calendars/:id", {
      params: { id: Schema.String },
      payload: UpdateGoogleCalendarPayload,
      success: GoogleCalendarItem,
      error: [NotFoundError, InternalError]
    })
  )
  .middleware(CloudflareAccessMiddleware)

export const LunaCalApi = HttpApi.make("lunacal")
  .add(PublicGroup, AdminGroup)
  .prefix("/api")
