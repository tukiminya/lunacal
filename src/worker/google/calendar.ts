import { Effect } from "effect"
import { BadRequestError, InternalError, NotFoundError } from "../../shared/errors.ts"
import type { BookingDetail, GoogleCalendarAccount } from "../../shared/schemas.ts"
import {
  dbGetBookingGoogleEventRef,
  dbGetGoogleAccountById,
  dbGetGoogleAccountRecordById,
  dbGetWriteTargetGoogleAccount,
  dbListGoogleAccountsWithConflictCalendars,
  dbSetBookingGoogleEvent,
  dbSyncGoogleCalendarsForAccount
} from "../db/repository.ts"
import type { ExistingBookingInterval } from "../domain/slots.ts"
import type { WorkerEnv } from "../env.ts"
import {
  fetchGoogleCalendarList,
  getValidAccessToken,
  GOOGLE_CALENDAR_API_BASE
} from "./oauth.ts"

export {
  completeGoogleOAuthCallback,
  createGoogleAuthUrlWithStore,
  createKvOAuthStateStore,
  getValidAccessToken,
  GOOGLE_OAUTH_SCOPES,
  isGoogleOAuthConfigured,
  OAUTH_STATE_TTL_SECONDS,
  resolveGoogleRedirectUri,
  startGoogleOAuth,
  type OAuthStateStore,
  type StoredOAuthState
} from "./oauth.ts"

export const syncGoogleAccountCalendars = (
  accountId: string
): Effect.Effect<
  GoogleCalendarAccount,
  NotFoundError | BadRequestError | InternalError,
  WorkerEnv
> =>
  Effect.gen(function* () {
    const record = yield* dbGetGoogleAccountRecordById(accountId)
    if (!record) {
      return yield* new NotFoundError({
        message: "指定された Google アカウントが見つかりません。"
      })
    }

    const accessToken = yield* getValidAccessToken(record)
    const calendars = yield* Effect.tryPromise({
      try: () => fetchGoogleCalendarList(accessToken),
      catch: (err) =>
        new InternalError({
          message: `カレンダー一覧の同期に失敗しました: ${err instanceof Error ? err.message : String(err)}`
        })
    })

    yield* dbSyncGoogleCalendarsForAccount(accountId, calendars)
    const refreshed = yield* dbGetGoogleAccountById(accountId)
    if (!refreshed) {
      return yield* new NotFoundError({
        message: "指定された Google アカウントが見つかりません。"
      })
    }
    return refreshed
  })

interface FreeBusyResponse {
  readonly calendars?: Record<
    string,
    {
      readonly busy?: ReadonlyArray<{ readonly start: string; readonly end: string }>
    }
  >
}

async function queryFreeBusy(
  accessToken: string,
  calendarIds: ReadonlyArray<string>,
  timeMin: string,
  timeMax: string
): Promise<ReadonlyArray<ExistingBookingInterval>> {
  const res = await fetch(`${GOOGLE_CALENDAR_API_BASE}/freeBusy`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      timeMin,
      timeMax,
      items: calendarIds.map((id) => ({ id }))
    })
  })
  if (!res.ok) {
    throw new Error(`Google freeBusy failed (${res.status})`)
  }
  const data = (await res.json()) as FreeBusyResponse
  const intervals: Array<ExistingBookingInterval> = []
  for (const cal of Object.values(data.calendars ?? {})) {
    for (const busy of cal.busy ?? []) {
      const startMs = Date.parse(busy.start)
      const endMs = Date.parse(busy.end)
      if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs > startMs) {
        const startAt = new Date(startMs).toISOString()
        const endAt = new Date(endMs).toISOString()
        intervals.push({
          startAt,
          endAt,
          blockedStartAt: startAt,
          blockedEndAt: endAt
        })
      }
    }
  }
  return intervals
}

export interface GoogleBusyFetchResult {
  readonly connected: boolean
  readonly busy: ReadonlyArray<ExistingBookingInterval>
}

export const fetchAllGoogleBusyIntervalsWithStatus = (
  rangeStartIso: string,
  rangeEndIso: string
): Effect.Effect<GoogleBusyFetchResult, never, WorkerEnv> =>
  Effect.gen(function* () {
    const accountsWithCalendars = yield* dbListGoogleAccountsWithConflictCalendars().pipe(
      Effect.catch(() => Effect.succeed([] as const))
    )
    if (accountsWithCalendars.length === 0) {
      return { connected: false, busy: [] }
    }

    const perAccountResults = yield* Effect.all(
      accountsWithCalendars.map(({ account, calendarIds }) =>
        Effect.gen(function* () {
          const accessToken = yield* getValidAccessToken(account)
          return yield* Effect.tryPromise({
            try: () => queryFreeBusy(accessToken, calendarIds, rangeStartIso, rangeEndIso),
            catch: (err) =>
              new InternalError({
                message: `freeBusy failed for ${account.email}: ${err instanceof Error ? err.message : String(err)}`
              })
          })
        }).pipe(
          Effect.catch((err) => {
            console.error("[lunacal] Google Calendar freeBusy error:", err.message)
            return Effect.succeed([] as ReadonlyArray<ExistingBookingInterval>)
          })
        )
      ),
      { concurrency: "unbounded" }
    )

    return {
      connected: true,
      busy: perAccountResults.flat()
    }
  })

export const fetchAllGoogleBusyIntervals = (
  rangeStartIso: string,
  rangeEndIso: string
): Effect.Effect<ReadonlyArray<ExistingBookingInterval>, never, WorkerEnv> =>
  fetchAllGoogleBusyIntervalsWithStatus(rangeStartIso, rangeEndIso).pipe(Effect.map((r) => r.busy))

export const createGoogleEventForBooking = (
  booking: BookingDetail,
  manageUrl: string
): Effect.Effect<string | null, never, WorkerEnv> =>
  Effect.gen(function* () {
    const writeAccount = yield* dbGetWriteTargetGoogleAccount()
    if (!writeAccount) return null

    const accessToken = yield* getValidAccessToken(writeAccount)
    const calendarId = writeAccount.writeCalendarId || "primary"
    const isGoogleMeet = booking.eventLocationType === "google_meet"
    const description = [
      `予約者: ${booking.attendeeName} (${booking.attendeeEmail})`,
      booking.notes ? `メモ:\n${booking.notes}` : "",
      `予約の確認・キャンセル: ${manageUrl}`
    ]
      .filter(Boolean)
      .join("\n\n")

    const endpoint = new URL(
      `${GOOGLE_CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events`
    )
    endpoint.searchParams.set("sendUpdates", "none")
    if (isGoogleMeet) {
      endpoint.searchParams.set("conferenceDataVersion", "1")
    }

    const body: Record<string, unknown> = {
      summary: `${booking.eventTitle} — ${booking.attendeeName}`,
      description,
      location: booking.eventLocation || undefined,
      start: { dateTime: booking.startAt },
      end: { dateTime: booking.endAt },
      attendees: [
        {
          email: booking.attendeeEmail,
          displayName: booking.attendeeName
        }
      ]
    }

    if (isGoogleMeet) {
      body.conferenceData = {
        createRequest: {
          requestId: booking.uid,
          conferenceSolutionKey: { type: "hangoutsMeet" }
        }
      }
    }

    const created = yield* Effect.tryPromise({
      try: async () => {
        const res = await fetch(endpoint.toString(), {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify(body)
        })
        if (!res.ok) {
          throw new Error(`Google insert event failed (${res.status})`)
        }
        return (await res.json()) as {
          readonly id?: string
          readonly hangoutLink?: string
          readonly conferenceData?: {
            readonly entryPoints?: ReadonlyArray<{
              readonly entryPointType?: string
              readonly uri?: string
            }>
          }
        }
      },
      catch: (err) =>
        new InternalError({
          message: err instanceof Error ? err.message : String(err)
        })
    })

    const meetUrl = isGoogleMeet
      ? created.hangoutLink?.trim() ||
        created.conferenceData?.entryPoints?.find((ep) => ep.entryPointType === "video")?.uri?.trim() ||
        undefined
      : undefined

    if (created.id) {
      yield* dbSetBookingGoogleEvent(
        booking.id,
        {
          googleAccountId: writeAccount.id,
          googleCalendarId: calendarId,
          googleEventId: created.id
        },
        meetUrl
      )
    }

    return meetUrl ?? null
  }).pipe(
    Effect.catch((err) => {
      console.error("[lunacal] Failed to create Google Calendar event:", err.message)
      return Effect.succeed(null)
    })
  )

export const deleteGoogleEventForBooking = (
  bookingId: string
): Effect.Effect<void, never, WorkerEnv> =>
  Effect.gen(function* () {
    const ref = yield* dbGetBookingGoogleEventRef(bookingId)
    if (!ref) return

    const account = yield* dbGetGoogleAccountRecordById(ref.googleAccountId)
    if (!account) return

    const accessToken = yield* getValidAccessToken(account)
    yield* Effect.tryPromise({
      try: async () => {
        const res = await fetch(
          `${GOOGLE_CALENDAR_API_BASE}/calendars/${encodeURIComponent(ref.googleCalendarId)}/events/${encodeURIComponent(ref.googleEventId)}?sendUpdates=none`,
          {
            method: "DELETE",
            headers: {
              Authorization: `Bearer ${accessToken}`
            }
          }
        )
        if (!res.ok && res.status !== 404 && res.status !== 410) {
          throw new Error(`Google delete event failed (${res.status})`)
        }
      },
      catch: (err) =>
        new InternalError({
          message: err instanceof Error ? err.message : String(err)
        })
    })
  }).pipe(
    Effect.catch((err) => {
      console.error("[lunacal] Failed to delete Google Calendar event:", err.message)
      return Effect.void
    })
  )
