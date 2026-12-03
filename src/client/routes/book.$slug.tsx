import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import {
  AlertCircle,
  ArrowLeft,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Globe,
  Loader2,
  ShieldCheck,
  Sparkles
} from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import type { TimeSlot } from "../../shared/schemas.ts"
import { HostAvatar } from "../components/HostAvatar.tsx"
import { LocationDisplay } from "../components/LocationDisplay.tsx"
import { Logo } from "../components/Logo.tsx"
import { ApiClientError, runApi } from "../lib/api.ts"
import {
  formatDateLong,
  formatMonthHeading,
  formatTime,
  formatTimeRange,
  formatYm,
  formatYmd,
  formatYmdLabel,
  getBrowserTimezone,
  getTimezoneOptions,
  getTodayYmdInTz
} from "../lib/date.ts"

export const Route = createFileRoute("/book/$slug")({
  component: BookingSlugPage
})

const WEEKDAY_HEADERS = ["日", "月", "火", "水", "木", "金", "土"]

function buildMonthGrid(year: number, month: number): Array<string | null> {
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay()
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const cells: Array<string | null> = []
  for (let i = 0; i < firstDow; i++) {
    cells.push(null)
  }
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(formatYmd(year, month, day))
  }
  while (cells.length % 7 !== 0) {
    cells.push(null)
  }
  return cells
}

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
            notes
          }
        })
      ),
    onSuccess: (booking) => {
      queryClient.invalidateQueries({ queryKey: ["public", "slots", slug] })
      queryClient.invalidateQueries({ queryKey: ["public", "available-dates", slug] })
      navigate({ to: "/bookings/$uid", params: { uid: booking.uid } })
    },
    onError: (err) => {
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

  const monthGrid = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth])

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
              /* Booking Form Panel */
              <section className="p-6 sm:p-8">
                <div className="mb-6 flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold text-zinc-900">予約者情報の入力</h2>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      {eventType.requiresApproval
                        ? "必要事項をご入力のうえ予約を申し込んでください（ホストの承認後に確定します）。"
                        : "必要事項をご入力のうえ予約を確定してください。"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSlot(null)
                      setFormError(null)
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    日時を変更
                  </button>
                </div>

                {formError && (
                  <div className="mb-5 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-700">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label
                      htmlFor="attendee-name"
                      className="block text-sm font-medium text-zinc-800"
                    >
                      お名前 <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="attendee-name"
                      type="text"
                      required
                      maxLength={120}
                      value={attendeeName}
                      onChange={(e) => setAttendeeName(e.target.value)}
                      placeholder="山田 太郎"
                      className="mt-1.5 w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm text-zinc-900 outline-none transition focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="attendee-email"
                      className="block text-sm font-medium text-zinc-800"
                    >
                      メールアドレス <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="attendee-email"
                      type="email"
                      required
                      maxLength={254}
                      value={attendeeEmail}
                      onChange={(e) => setAttendeeEmail(e.target.value)}
                      placeholder="taro@example.com"
                      className="mt-1.5 w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm text-zinc-900 outline-none transition focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="attendee-notes"
                      className="block text-sm font-medium text-zinc-800"
                    >
                      事前メモ・ご相談内容（任意）
                    </label>
                    <textarea
                      id="attendee-notes"
                      rows={4}
                      maxLength={2000}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="当日お話ししたい内容や背景などがあればご記入ください。"
                      className="mt-1.5 w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm text-zinc-900 outline-none transition focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSlot(null)
                        setFormError(null)
                      }}
                      className="rounded-lg px-4 py-2 text-sm font-medium text-zinc-600 transition hover:bg-zinc-100"
                    >
                      戻る
                    </button>
                    <button
                      type="submit"
                      disabled={createBookingMutation.isPending}
                      className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {createBookingMutation.isPending && (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      )}
                      {eventType.requiresApproval ? "予約を申し込む（承認待ち）" : "予約を確定する"}
                    </button>
                  </div>
                </form>
              </section>
            ) : (
              <>
                {/* Center Calendar Panel */}
                <section className="p-6">
                  <div className="mb-5 flex items-center justify-between">
                    <h2 className="text-base font-semibold text-zinc-900">
                      {formatMonthHeading(viewYear, viewMonth)}
                    </h2>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={handlePrevMonth}
                        disabled={!canGoPrevMonth}
                        aria-label="前の月"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 text-zinc-700 transition hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={handleNextMonth}
                        aria-label="次の月"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 text-zinc-700 transition hover:bg-zinc-50"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-zinc-400">
                    {WEEKDAY_HEADERS.map((label) => (
                      <div key={label} className="py-2">
                        {label}
                      </div>
                    ))}
                  </div>

                  <div className="mt-1 grid grid-cols-7 gap-1.5">
                    {monthGrid.map((ymd, idx) => {
                      if (!ymd) {
                        return <div key={`empty-${idx}`} className="aspect-square" />
                      }
                      const dayNum = Number(ymd.slice(8, 10))
                      const isAvailable = availableDateSet.has(ymd)
                      const isSelected = selectedDate === ymd
                      const isToday = ymd === todayYmd

                      return (
                        <button
                          key={ymd}
                          type="button"
                          disabled={!isAvailable}
                          onClick={() => setSelectedDate(ymd)}
                          className={`relative flex aspect-square items-center justify-center rounded-xl text-sm font-medium transition ${
                            isSelected
                              ? "bg-zinc-900 text-white shadow-xs"
                              : isAvailable
                                ? "bg-zinc-100/90 text-zinc-900 hover:bg-zinc-200/80"
                                : "cursor-not-allowed text-zinc-300"
                          }`}
                        >
                          <span>{dayNum}</span>
                          {isToday && (
                            <span
                              className={`absolute bottom-1.5 h-1 w-1 rounded-full ${
                                isSelected ? "bg-white" : "bg-zinc-900"
                              }`}
                            />
                          )}
                        </button>
                      )
                    })}
                  </div>

                  {datesQuery.isLoading && (
                    <div className="mt-4 flex items-center justify-center gap-2 text-xs text-zinc-400">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      空き日程を確認中...
                    </div>
                  )}
                  {!datesQuery.isLoading && availableDateSet.size === 0 && (
                    <p className="mt-4 text-center text-xs text-zinc-500">
                      この月に予約可能な枠はありません。翌月をご確認ください。
                    </p>
                  )}
                </section>

                {/* Right Time Slots Panel */}
                <section className="flex flex-col p-6">
                  <div className="mb-4 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-zinc-900">
                      {selectedDate ? formatYmdLabel(selectedDate) : "日付を選択"}
                    </h3>
                    <div className="inline-flex rounded-lg border border-zinc-200 p-0.5 text-[11px] font-medium">
                      <button
                        type="button"
                        onClick={() => setUse24h(false)}
                        className={`rounded-md px-2 py-0.5 transition ${
                          !use24h ? "bg-zinc-900 text-white" : "text-zinc-500 hover:text-zinc-900"
                        }`}
                      >
                        12h
                      </button>
                      <button
                        type="button"
                        onClick={() => setUse24h(true)}
                        className={`rounded-md px-2 py-0.5 transition ${
                          use24h ? "bg-zinc-900 text-white" : "text-zinc-500 hover:text-zinc-900"
                        }`}
                      >
                        24h
                      </button>
                    </div>
                  </div>

                  {formError && (
                    <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
                      {formError}
                    </div>
                  )}

                  {!selectedDate ? (
                    <div className="flex flex-1 items-center justify-center py-10 text-center text-xs text-zinc-400">
                      カレンダーから予約可能な日付をお選びください
                    </div>
                  ) : slotsQuery.isLoading ? (
                    <div className="space-y-2">
                      {[1, 2, 3, 4, 5].map((i) => (
                        <div key={i} className="h-10 animate-pulse rounded-lg bg-zinc-100" />
                      ))}
                    </div>
                  ) : (slotsQuery.data?.slots.length ?? 0) === 0 ? (
                    <div className="flex flex-1 items-center justify-center py-10 text-center text-xs text-zinc-500">
                      この日は空き枠がありません
                    </div>
                  ) : (
                    <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                      {recommendedSlotItems.length > 0 && (
                        <div className="mb-3 rounded-xl border border-amber-200/80 bg-amber-50/60 p-2.5">
                          <div className="mb-2 flex items-center gap-1 text-[11px] font-semibold text-amber-800">
                            <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                            <span>おすすめの時間帯</span>
                          </div>
                          <div className="space-y-1.5">
                            {recommendedSlotItems.map(({ slot, reason }) => (
                              <button
                                key={`rec-${slot.startAt}`}
                                type="button"
                                onClick={() => {
                                  setFormError(null)
                                  setSelectedSlot(slot)
                                }}
                                className="w-full rounded-lg border border-amber-200 bg-white px-2.5 py-2 text-left transition hover:border-zinc-900 hover:bg-zinc-900 hover:text-white group"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-sm font-semibold">
                                    {formatTime(slot.startAt, timezone, use24h)}
                                  </span>
                                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 group-hover:bg-white/20 group-hover:text-white">
                                    おすすめ
                                  </span>
                                </div>
                                <p className="mt-0.5 text-[11px] leading-snug text-zinc-500 group-hover:text-zinc-300">
                                  {reason}
                                </p>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {slotsQuery.data!.slots.map((slot) => {
                        const recReason = recommendedByStartAt.get(slot.startAt)
                        return (
                          <button
                            key={slot.startAt}
                            type="button"
                            title={recReason}
                            onClick={() => {
                              setFormError(null)
                              setSelectedSlot(slot)
                            }}
                            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm font-medium text-zinc-900 transition hover:border-zinc-900 hover:bg-zinc-900 hover:text-white"
                          >
                            <span>{formatTime(slot.startAt, timezone, use24h)}</span>
                            {recReason && <Sparkles className="h-3.5 w-3.5 text-amber-500" />}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </section>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
