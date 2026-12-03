import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import {
  ArrowLeft,
  Calendar as CalendarIcon,
  Clock,
  Globe,
  Loader2,
  ShieldCheck
} from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import type { TimeSlot } from "../../shared/schemas.ts"
import { BookingFormPanel } from "../components/booking/BookingFormPanel.tsx"
import { MonthCalendarGrid } from "../components/booking/MonthCalendarGrid.tsx"
import { TimeSlotsPanel } from "../components/booking/TimeSlotsPanel.tsx"
import { HostAvatar } from "../components/HostAvatar.tsx"
import { LocationDisplay } from "../components/LocationDisplay.tsx"
import { Logo } from "../components/Logo.tsx"
import { ApiClientError, runApi } from "../lib/api.ts"
import {
  formatDateLong,
  formatTimeRange,
  formatYm,
  getBrowserTimezone,
  getTimezoneOptions,
  getTodayYmdInTz
} from "../lib/date.ts"

export const Route = createFileRoute("/book/$slug")({
  component: BookingSlugPage
})

function BookingSlugPage() {
  const { slug } = Route.useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const [timezone, setTimezone] = useState<string>(() => getBrowserTimezone())
  const [use24h, setUse24h] = useState<boolean>(true)

  const todayYmd = useMemo(() => getTodayYmdInTz(timezone), [timezone])
  const initialYear = Number(todayYmd.slice(0, 4))
  const initialMonth = Number(todayYmd.slice(5, 7))

  const [viewYear, setViewYear] = useState<number>(initialYear)
  const [viewMonth, setViewMonth] = useState<number>(initialMonth)
  const [selectedDuration, setSelectedDuration] = useState<number | null>(null)
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const [selectedSlot, setSelectedSlot] = useState<TimeSlot | null>(null)

  const [attendeeName, setAttendeeName] = useState("")
  const [attendeeEmail, setAttendeeEmail] = useState("")
  const [notes, setNotes] = useState("")
  const [formError, setFormError] = useState<string | null>(null)
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null)
  const [turnstileResetKey, setTurnstileResetKey] = useState(0)

  const monthYm = formatYm(viewYear, viewMonth)
  const timezoneOptions = useMemo(() => getTimezoneOptions(timezone), [timezone])

  const eventQuery = useQuery({
    queryKey: ["public", "event-type", slug],
    queryFn: () => runApi((client) => client.public.getEventType({ params: { slug } }))
  })

  useEffect(() => {
    const et = eventQuery.data?.eventType
    if (!et) return
    const queryDuration =
      typeof window !== "undefined"
        ? Number(new URLSearchParams(window.location.search).get("duration") ?? "")
        : Number.NaN
    if (
      et.durationOptions.length >= 2 &&
      Number.isInteger(queryDuration) &&
      et.durationOptions.includes(queryDuration)
    ) {
      setSelectedDuration(queryDuration)
    } else {
      setSelectedDuration(et.durationMinutes)
    }
    setSelectedSlot(null)
  }, [eventQuery.data?.eventType])

  const activeDuration = selectedDuration ?? eventQuery.data?.eventType.durationMinutes ?? null

  const datesQuery = useQuery({
    queryKey: ["public", "available-dates", slug, monthYm, timezone, activeDuration],
    enabled: Boolean(eventQuery.data && activeDuration !== null),
    queryFn: () =>
      runApi((client) =>
        client.public.getAvailableDates({
          params: { slug },
          query: {
            month: monthYm,
            timezone,
            duration: activeDuration !== null ? String(activeDuration) : undefined
          }
        })
      )
  })

  const availableDateSet = useMemo(
    () => new Set(datesQuery.data?.availableDates ?? []),
    [datesQuery.data]
  )

  useEffect(() => {
    const dates = datesQuery.data?.availableDates ?? []
    if (dates.length === 0) {
      if (selectedDate && selectedDate.startsWith(monthYm)) {
        setSelectedDate(null)
      }
      return
    }
    if (!selectedDate || !selectedDate.startsWith(monthYm) || !availableDateSet.has(selectedDate)) {
      setSelectedDate(dates[0] ?? null)
    }
  }, [datesQuery.data, monthYm, availableDateSet, selectedDate])

  const slotsQuery = useQuery({
    queryKey: ["public", "slots", slug, selectedDate, timezone, activeDuration],
    enabled: Boolean(eventQuery.data && selectedDate && activeDuration !== null),
    queryFn: () =>
      runApi((client) =>
        client.public.getSlots({
          params: { slug },
          query: {
            date: selectedDate!,
            timezone,
            duration: activeDuration !== null ? String(activeDuration) : undefined
          }
        })
      )
  })

  const recommendedQuery = useQuery({
    queryKey: ["public", "recommended-slots", slug, selectedDate, timezone, activeDuration],
    enabled: Boolean(
      eventQuery.data &&
        selectedDate &&
        activeDuration !== null &&
        (slotsQuery.data?.slots.length ?? 0) > 0
    ),
    staleTime: 60_000,
    retry: false,
    queryFn: () =>
      runApi((client) =>
        client.public.getRecommendedSlots({
          params: { slug },
          query: {
            date: selectedDate!,
            timezone,
            duration: activeDuration !== null ? String(activeDuration) : undefined
          }
        })
      )
  })

  const recommendedByStartAt = useMemo(() => {
    const map = new Map<string, string>()
    if (recommendedQuery.data?.enabled) {
      for (const rec of recommendedQuery.data.recommendations) {
        map.set(rec.startAt, rec.reason)
      }
    }
    return map
  }, [recommendedQuery.data])

  const recommendedSlotItems = useMemo(() => {
    if (!recommendedQuery.data?.enabled || !slotsQuery.data) return []
    const byStart = new Map(slotsQuery.data.slots.map((s) => [s.startAt, s]))
    const result: Array<{ readonly slot: TimeSlot; readonly reason: string }> = []
    for (const rec of recommendedQuery.data.recommendations) {
      const slot = byStart.get(rec.startAt)
      if (slot) {
        result.push({ slot, reason: rec.reason })
      }
    }
    return result
  }, [recommendedQuery.data, slotsQuery.data])

  const createBookingMutation = useMutation({
    mutationFn: () =>
      runApi((client) =>
        client.public.createBooking({
          payload: {
            eventTypeSlug: slug,
            startAt: selectedSlot!.startAt,
            durationMinutes: activeDuration ?? undefined,
            attendeeName,
            attendeeEmail,
            attendeeTimezone: timezone,
            notes,
            turnstileToken: turnstileToken ?? undefined
          }
        })
      ),
    onSuccess: (booking) => {
      queryClient.invalidateQueries({ queryKey: ["public", "slots", slug] })
      queryClient.invalidateQueries({ queryKey: ["public", "available-dates", slug] })
      navigate({ to: "/bookings/$uid", params: { uid: booking.uid } })
    },
    onError: (err) => {
      setTurnstileToken(null)
      setTurnstileResetKey((k) => k + 1)
      if (err instanceof ApiClientError) {
        setFormError(err.message)
        if (err.tag === "ConflictError") {
          setSelectedSlot(null)
          queryClient.invalidateQueries({ queryKey: ["public", "slots", slug] })
          queryClient.invalidateQueries({ queryKey: ["public", "available-dates", slug] })
        }
      } else {
        setFormError("予約の作成に失敗しました。もう一度お試しください。")
      }
    }
  })

  const handlePrevMonth = () => {
    setSelectedSlot(null)
    if (viewMonth === 1) {
      setViewYear((y) => y - 1)
      setViewMonth(12)
    } else {
      setViewMonth((m) => m - 1)
    }
  }

  const handleNextMonth = () => {
    setSelectedSlot(null)
    if (viewMonth === 12) {
      setViewYear((y) => y + 1)
      setViewMonth(1)
    } else {
      setViewMonth((m) => m + 1)
    }
  }

  const canGoPrevMonth =
    viewYear > initialYear || (viewYear === initialYear && viewMonth > initialMonth)

  if (eventQuery.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50">
        <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
      </div>
    )
  }

  if (eventQuery.error || !eventQuery.data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4 text-center">
        <h1 className="text-lg font-semibold text-zinc-900">予約メニューが見つかりません</h1>
        <p className="mt-2 text-sm text-zinc-500">
          URLが正しいかご確認のうえ、トップページから選択してください。
        </p>
        <Link
          to="/"
          className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800"
        >
          <ArrowLeft className="h-4 w-4" />
          一覧へ戻る
        </Link>
      </div>
    )
  }

  const { host, eventType } = eventQuery.data
  const turnstileSiteKey = import.meta.env.DEV ? null : eventQuery.data.turnstileSiteKey

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    if (!selectedSlot) return
    if (!attendeeName.trim()) {
      setFormError("お名前を入力してください。")
      return
    }
    if (!attendeeEmail.trim()) {
      setFormError("メールアドレスを入力してください。")
      return
    }
    if (turnstileSiteKey && !turnstileToken) {
      setFormError("ボット検証（Turnstile）を完了してください。")
      return
    }
    createBookingMutation.mutate()
  }

  return (
    <div className="min-h-screen bg-zinc-50 px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-5xl">
        <div className="mb-5 flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 transition hover:text-zinc-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            予約メニュー一覧へ戻る
          </Link>
          <Link to="/" aria-label="LunaCal" className="transition hover:opacity-80">
            <Logo className="h-5 w-auto" />
          </Link>
        </div>

        <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xs">
          <div className="h-1.5 w-full" style={{ backgroundColor: eventType.color }} />

          <div
            className={
              selectedSlot
                ? "grid grid-cols-1 divide-y divide-zinc-200 md:grid-cols-[300px_1fr] md:divide-x md:divide-y-0"
                : "grid grid-cols-1 divide-y divide-zinc-200 lg:grid-cols-[290px_1fr_260px] lg:divide-x lg:divide-y-0"
            }
          >
            {/* Left Info Panel */}
            <aside className="flex flex-col justify-between p-6">
              <div>
                <div className="flex items-center gap-2">
                  <HostAvatar name={host.name} avatarUrl={host.avatarUrl} size="sm" />
                  <p className="text-xs font-medium text-zinc-500">{host.name}</p>
                </div>
                <h1 className="mt-2.5 text-xl font-bold tracking-tight text-zinc-900">
                  {eventType.title}
                </h1>
                {eventType.description && (
                  <p className="mt-3 text-sm leading-relaxed text-zinc-600">
                    {eventType.description}
                  </p>
                )}

                <div className="mt-6 space-y-2.5 text-sm text-zinc-600">
                  {eventType.durationOptions.length >= 2 ? (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2.5">
                        <Clock className="h-4 w-4 shrink-0 text-zinc-400" />
                        <span>所要時間を選択</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 pl-6">
                        {eventType.durationOptions.map((min) => {
                          const isCurrent = (activeDuration ?? eventType.durationMinutes) === min
                          return (
                            <button
                              key={min}
                              type="button"
                              onClick={() => {
                                setSelectedDuration(min)
                                setSelectedSlot(null)
                                setFormError(null)
                              }}
                              className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                                isCurrent
                                  ? "border-zinc-900 bg-zinc-900 text-white"
                                  : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400"
                              }`}
                            >
                              {min}分
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2.5">
                      <Clock className="h-4 w-4 shrink-0 text-zinc-400" />
                      <span>{eventType.durationMinutes}分</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2.5">
                    <CalendarIcon className="h-4 w-4 shrink-0 text-zinc-400" />
                    <span>
                      {eventType.allowWeekends ? "休日も予約可（土日含む）" : "平日限定（月〜金）"}
                    </span>
                  </div>
                  {eventType.requiresApproval && (
                    <div className="flex items-center gap-2.5 text-indigo-700">
                      <ShieldCheck className="h-4 w-4 shrink-0 text-indigo-500" />
                      <span>承認制（ホストの承認後に確定）</span>
                    </div>
                  )}
                  {(eventType.locationType === "google_meet" || eventType.location) && (
                    <div className="flex items-start gap-2.5">
                      <LocationDisplay
                        locationType={eventType.locationType}
                        location={eventType.location}
                        iconClassName="h-4 w-4"
                        className="gap-2.5"
                      />
                    </div>
                  )}
                  {selectedSlot && (
                    <div className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5">
                      <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
                        <CalendarIcon className="h-3.5 w-3.5" />
                        選択中の日時
                      </div>
                      <p className="mt-1.5 text-sm font-semibold text-zinc-900">
                        {formatDateLong(selectedSlot.startAt, timezone)}
                      </p>
                      <p className="mt-0.5 text-sm text-zinc-700">
                        {formatTimeRange(selectedSlot.startAt, selectedSlot.endAt, timezone, use24h)}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-8 border-t border-zinc-100 pt-4">
                <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-500">
                  <Globe className="h-3.5 w-3.5" />
                  タイムゾーン
                </label>
                <select
                  value={timezone}
                  onChange={(e) => {
                    setTimezone(e.target.value)
                    setSelectedSlot(null)
                  }}
                  className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-800 outline-none focus:border-zinc-900"
                >
                  {timezoneOptions.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </div>
            </aside>

            {selectedSlot ? (
              <BookingFormPanel
                requiresApproval={eventType.requiresApproval}
                formError={formError}
                attendeeName={attendeeName}
                attendeeEmail={attendeeEmail}
                notes={notes}
                isSubmitting={createBookingMutation.isPending}
                turnstileSiteKey={turnstileSiteKey}
                turnstileToken={turnstileToken}
                turnstileResetKey={turnstileResetKey}
                onTurnstileVerify={(token) => {
                  setTurnstileToken(token)
                  setFormError(null)
                }}
                onTurnstileExpire={() => setTurnstileToken(null)}
                onTurnstileError={() => {
                  setTurnstileToken(null)
                  setFormError("ボット検証でエラーが発生しました。もう一度お試しください。")
                }}
                onChangeAttendeeName={setAttendeeName}
                onChangeAttendeeEmail={setAttendeeEmail}
                onChangeNotes={setNotes}
                onBack={() => {
                  setSelectedSlot(null)
                  setTurnstileToken(null)
                  setFormError(null)
                }}
                onSubmit={handleSubmit}
              />
            ) : (
              <>
                <section className="p-6">
                  <MonthCalendarGrid
                    viewYear={viewYear}
                    viewMonth={viewMonth}
                    canGoPrevMonth={canGoPrevMonth}
                    onPrevMonth={handlePrevMonth}
                    onNextMonth={handleNextMonth}
                    availableDateSet={availableDateSet}
                    selectedDate={selectedDate}
                    todayYmd={todayYmd}
                    onSelectDate={setSelectedDate}
                    isLoading={datesQuery.isLoading}
                    emptyMessage="この月に予約可能な枠はありません。翌月をご確認ください。"
                  />
                </section>

                <TimeSlotsPanel
                  selectedDate={selectedDate}
                  timezone={timezone}
                  use24h={use24h}
                  onChangeUse24h={setUse24h}
                  formError={formError}
                  isLoading={slotsQuery.isLoading}
                  slots={slotsQuery.data?.slots ?? []}
                  recommendedSlotItems={recommendedSlotItems}
                  recommendedByStartAt={recommendedByStartAt}
                  onSelectSlot={(slot) => {
                    setFormError(null)
                    setTurnstileToken(null)
                    setSelectedSlot(slot)
                  }}
                />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
