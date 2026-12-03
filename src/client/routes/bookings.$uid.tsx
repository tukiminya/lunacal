import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import {
  AlertCircle,
  Calendar,
  CalendarSync,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Globe,
  Loader2,
  MapPin,
  User,
  XCircle
} from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import type { BookingDetail, TimeSlot } from "../../shared/schemas.ts"
import { LocationDisplay } from "../components/LocationDisplay.tsx"
import { Logo } from "../components/Logo.tsx"
import { ApiClientError, runApi } from "../lib/api.ts"
import {
  downloadIcsFile,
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

export const Route = createFileRoute("/bookings/$uid")({
  component: BookingConfirmationPage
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

function ReschedulePicker({
  booking,
  onRescheduled
}: {
  readonly booking: BookingDetail
  readonly onRescheduled: (updated: BookingDetail) => void
}) {
  const queryClient = useQueryClient()
  const [timezone, setTimezone] = useState<string>(
    () => booking.attendeeTimezone || getBrowserTimezone()
  )
  const [use24h, setUse24h] = useState(true)

  const todayYmd = useMemo(() => getTodayYmdInTz(timezone), [timezone])
  const initialYear = Number(todayYmd.slice(0, 4))
  const initialMonth = Number(todayYmd.slice(5, 7))

  const [viewYear, setViewYear] = useState(initialYear)
  const [viewMonth, setViewMonth] = useState(initialMonth)
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const [selectedSlot, setSelectedSlot] = useState<TimeSlot | null>(null)
  const [rescheduleError, setRescheduleError] = useState<string | null>(null)

  const slug = booking.eventTypeSlug
  const monthYm = formatYm(viewYear, viewMonth)
  const timezoneOptions = useMemo(() => getTimezoneOptions(timezone), [timezone])
  const monthGrid = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth])

  const datesQuery = useQuery({
    queryKey: [
      "public",
      "available-dates",
      slug,
      monthYm,
      timezone,
      booking.eventDurationMinutes
    ],
    enabled: Boolean(slug),
    queryFn: () =>
      runApi((client) =>
        client.public.getAvailableDates({
          params: { slug },
          query: {
            month: monthYm,
            timezone,
            duration: String(booking.eventDurationMinutes)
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
    queryKey: ["public", "slots", slug, selectedDate, timezone, booking.eventDurationMinutes],
    enabled: Boolean(slug && selectedDate),
    queryFn: () =>
      runApi((client) =>
        client.public.getSlots({
          params: { slug },
          query: {
            date: selectedDate!,
            timezone,
            duration: String(booking.eventDurationMinutes)
          }
        })
      )
  })

  const rescheduleMutation = useMutation({
    mutationFn: () =>
      runApi((client) =>
        client.public.rescheduleBooking({
          params: { uid: booking.uid },
          payload: {
            startAt: selectedSlot!.startAt,
            attendeeTimezone: timezone
          }
        })
      ),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["public", "slots", slug] })
      queryClient.invalidateQueries({ queryKey: ["public", "available-dates", slug] })
      setRescheduleError(null)
      onRescheduled(updated)
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        setRescheduleError(err.message)
        if (err.tag === "ConflictError") {
          setSelectedSlot(null)
          queryClient.invalidateQueries({ queryKey: ["public", "slots", slug] })
          queryClient.invalidateQueries({ queryKey: ["public", "available-dates", slug] })
        }
      } else {
        setRescheduleError("日程変更の送信に失敗しました。もう一度お試しください。")
      }
    }
  })

  const canGoPrevMonth =
    viewYear > initialYear || (viewYear === initialYear && viewMonth > initialMonth)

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

  if (!slug) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
        予約メニュー情報が見つからないため、新しい日時を選択できません。ホストへご連絡ください。
      </div>
    )
  }

  return (
    <div className="border-t border-indigo-100 bg-indigo-50/30 px-6 py-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-zinc-900">新しい日時を選択</h2>
          <p className="mt-0.5 text-xs text-zinc-500">
            ご都合の良い日程と時間帯をお選びください。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Globe className="h-3.5 w-3.5 text-zinc-400" />
          <select
            value={timezone}
            onChange={(e) => {
              setTimezone(e.target.value)
              setSelectedSlot(null)
            }}
            className="rounded-lg border border-zinc-200 bg-white px-2 py-1 text-xs text-zinc-800 outline-none focus:border-zinc-900"
          >
            {timezoneOptions.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
        </div>
      </div>

      {rescheduleError && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{rescheduleError}</span>
        </div>
      )}

      <div className="mt-4 grid grid-cols-1 gap-5 rounded-xl border border-zinc-200 bg-white p-4 sm:grid-cols-2">
        {/* Calendar */}
        <div>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-zinc-900">
              {formatMonthHeading(viewYear, viewMonth)}
            </h3>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handlePrevMonth}
                disabled={!canGoPrevMonth}
                aria-label="前の月"
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 text-zinc-700 transition hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-35"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                aria-label="次の月"
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 text-zinc-700 transition hover:bg-zinc-50"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-zinc-400">
            {WEEKDAY_HEADERS.map((label) => (
              <div key={label} className="py-1">
                {label}
              </div>
            ))}
          </div>

          <div className="mt-1 grid grid-cols-7 gap-1">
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
                  onClick={() => {
                    setSelectedDate(ymd)
                    setSelectedSlot(null)
                  }}
                  className={`relative flex aspect-square items-center justify-center rounded-lg text-xs font-medium transition ${
                    isSelected
                      ? "bg-zinc-900 text-white"
                      : isAvailable
                        ? "bg-zinc-100 text-zinc-900 hover:bg-zinc-200"
                        : "cursor-not-allowed text-zinc-300"
                  }`}
                >
                  <span>{dayNum}</span>
                  {isToday && (
                    <span
                      className={`absolute bottom-1 h-1 w-1 rounded-full ${
                        isSelected ? "bg-white" : "bg-zinc-900"
                      }`}
                    />
                  )}
                </button>
              )
            })}
          </div>

          {datesQuery.isLoading && (
            <div className="mt-3 flex items-center justify-center gap-1.5 text-xs text-zinc-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              空き日程を確認中...
            </div>
          )}
          {!datesQuery.isLoading && availableDateSet.size === 0 && (
            <p className="mt-3 text-center text-xs text-zinc-500">
              この月に予約可能な枠はありません。
            </p>
          )}
        </div>

        {/* Time Slots */}
        <div className="flex flex-col border-t border-zinc-100 pt-4 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-zinc-900">
              {selectedDate ? formatYmdLabel(selectedDate) : "日付を選択"}
            </h3>
            <div className="inline-flex rounded-lg border border-zinc-200 p-0.5 text-[10px] font-medium">
              <button
                type="button"
                onClick={() => setUse24h(false)}
                className={`rounded px-1.5 py-0.5 transition ${
                  !use24h ? "bg-zinc-900 text-white" : "text-zinc-500 hover:text-zinc-900"
                }`}
              >
                12h
              </button>
              <button
                type="button"
                onClick={() => setUse24h(true)}
                className={`rounded px-1.5 py-0.5 transition ${
                  use24h ? "bg-zinc-900 text-white" : "text-zinc-500 hover:text-zinc-900"
                }`}
              >
                24h
              </button>
            </div>
          </div>

          {!selectedDate ? (
            <div className="flex flex-1 items-center justify-center py-8 text-center text-xs text-zinc-400">
              予約可能な日付をお選びください
            </div>
          ) : slotsQuery.isLoading ? (
            <div className="space-y-1.5">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-9 animate-pulse rounded-lg bg-zinc-100" />
              ))}
            </div>
          ) : (slotsQuery.data?.slots.length ?? 0) === 0 ? (
            <div className="flex flex-1 items-center justify-center py-8 text-center text-xs text-zinc-500">
              この日は空き枠がありません
            </div>
          ) : (
            <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
              {slotsQuery.data!.slots.map((slot) => {
                const isChosen = selectedSlot?.startAt === slot.startAt
                return (
                  <button
                    key={slot.startAt}
                    type="button"
                    onClick={() => {
                      setRescheduleError(null)
                      setSelectedSlot(slot)
                    }}
                    className={`flex w-full items-center justify-center rounded-lg border px-3 py-2 text-xs font-medium transition ${
                      isChosen
                        ? "border-zinc-900 bg-zinc-900 text-white"
                        : "border-zinc-200 bg-white text-zinc-900 hover:border-zinc-900"
                    }`}
                  >
                    {formatTime(slot.startAt, timezone, use24h)}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {selectedSlot && (
        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-indigo-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[11px] font-medium text-indigo-700">選択中の新しい日時</p>
            <p className="mt-0.5 text-sm font-semibold text-zinc-900">
              {formatDateLong(selectedSlot.startAt, timezone)}{" "}
              {formatTimeRange(selectedSlot.startAt, selectedSlot.endAt, timezone, use24h)}
            </p>
          </div>
          <button
            type="button"
            disabled={rescheduleMutation.isPending}
            onClick={() => rescheduleMutation.mutate()}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-zinc-800 disabled:opacity-60"
          >
            {rescheduleMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {booking.eventRequiresApproval ? "この日時で再申請する" : "この日時で変更を確定"}
          </button>
        </div>
      )}
    </div>
  )
}

function BookingConfirmationPage() {
  const { uid } = Route.useParams()
  const queryClient = useQueryClient()

  const [copied, setCopied] = useState(false)
  const [showCancelForm, setShowCancelForm] = useState(false)
  const [cancelReason, setCancelReason] = useState("")
  const [cancelError, setCancelError] = useState<string | null>(null)

  const bookingQuery = useQuery({
    queryKey: ["public", "booking", uid],
    queryFn: () => runApi((client) => client.public.getBooking({ params: { uid } }))
  })

  const cancelMutation = useMutation({
    mutationFn: () =>
      runApi((client) =>
        client.public.cancelBooking({
          params: { uid },
          payload: { reason: cancelReason }
        })
      ),
    onSuccess: (updated) => {
      queryClient.setQueryData(["public", "booking", uid], updated)
      setShowCancelForm(false)
      setCancelError(null)
    },
    onError: (err) => {
      setCancelError(err instanceof ApiClientError ? err.message : "キャンセルに失敗しました。")
    }
  })

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // ignore clipboard errors
    }
  }

  if (bookingQuery.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50">
        <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
      </div>
    )
  }

  if (bookingQuery.error || !bookingQuery.data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4 text-center">
        <h1 className="text-lg font-semibold text-zinc-900">予約情報が見つかりません</h1>
        <p className="mt-2 text-sm text-zinc-500">URLをご確認のうえ再度アクセスしてください。</p>
        <Link
          to="/"
          className="mt-5 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800"
        >
          トップページへ戻る
        </Link>
      </div>
    )
  }

  const booking = bookingQuery.data
  const isPending = booking.status === "pending"
  const isConfirmed = booking.status === "confirmed"
  const isRescheduleRequested = booking.status === "reschedule_requested"
  const isCancelled = booking.status === "cancelled"
  const displayTz = booking.attendeeTimezone || booking.hostTimezone

  return (
    <div className="min-h-screen bg-zinc-50 px-4 py-12 sm:px-6">
      <div className={`mx-auto ${isRescheduleRequested ? "max-w-2xl" : "max-w-lg"}`}>
        <div className="mb-6 flex justify-center">
          <Link to="/" aria-label="LunaCal" className="transition hover:opacity-80">
            <Logo className="h-6 w-auto" />
          </Link>
        </div>
        <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xs">
          <div className="border-b border-zinc-100 px-6 py-8 text-center">
            {isCancelled ? (
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-600">
                <XCircle className="h-6 w-6" />
              </div>
            ) : isRescheduleRequested ? (
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-indigo-100 text-indigo-600">
                <CalendarSync className="h-6 w-6" />
              </div>
            ) : isPending ? (
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-600">
                <Clock className="h-6 w-6" />
              </div>
            ) : (
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <CheckCircle2 className="h-6 w-6" />
              </div>
            )}

            <h1 className="mt-4 text-xl font-bold text-zinc-900">
              {isCancelled
                ? "この予約はキャンセルされました"
                : isRescheduleRequested
                  ? "日程変更（リスケジュール）のお願い"
                  : isPending
                    ? "予約を受け付けました（承認待ち）"
                    : "予約が確定しました"}
            </h1>
            <p className="mt-1.5 text-sm text-zinc-500">
              {isCancelled
                ? booking.cancelledBy === "host"
                  ? "ホストによりキャンセルされました。"
                  : "予約者によりキャンセルされました。"
                : isRescheduleRequested
                  ? "ホストより別日時での調整リクエストが届いています。下記から新しい日時をお選びください。"
                  : isPending
                    ? "ホストによる承認後に予約が確定します。このページのURLを控えておくと、状況確認・日程変更・キャンセルが行えます。"
                    : "このページのURLを控えておくと、あとから確認・キャンセルできます。"}
            </p>
          </div>

          <div className="space-y-4 px-6 py-6 text-sm">
            {isRescheduleRequested && booking.rescheduleReason && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5">
                <p className="text-xs font-medium text-indigo-700">ホストからのメッセージ</p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-indigo-950">
                  {booking.rescheduleReason}
                </p>
              </div>
            )}

            <div className="grid grid-cols-[100px_1fr] gap-2">
              <span className="text-zinc-500">メニュー</span>
              <span className="font-medium text-zinc-900">{booking.eventTitle}</span>
            </div>

            <div className="grid grid-cols-[100px_1fr] gap-2">
              <span className="flex items-center gap-1.5 text-zinc-500">
                <Calendar className="h-3.5 w-3.5" />
                {isRescheduleRequested ? "元の日時" : "日時"}
              </span>
              <div>
                <p
                  className={`font-medium ${
                    isRescheduleRequested ? "text-zinc-400 line-through" : "text-zinc-900"
                  }`}
                >
                  {formatDateLong(booking.startAt, displayTz)}
                </p>
                <p
                  className={
                    isRescheduleRequested ? "text-zinc-400 line-through" : "text-zinc-700"
                  }
                >
                  {formatTimeRange(booking.startAt, booking.endAt, displayTz, true)}
                </p>
                <p className="mt-0.5 flex items-center gap-1 text-xs text-zinc-400">
                  <Globe className="h-3 w-3" />
                  {displayTz}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-[100px_1fr] gap-2">
              <span className="flex items-center gap-1.5 text-zinc-500">
                <Clock className="h-3.5 w-3.5" />
                所要時間
              </span>
              <span className="text-zinc-900">{booking.eventDurationMinutes}分</span>
            </div>

            {(booking.eventLocationType === "google_meet" || booking.eventLocation) && (
              <div className="grid grid-cols-[100px_1fr] gap-2">
                <span className="flex items-center gap-1.5 text-zinc-500">
                  <MapPin className="h-3.5 w-3.5" />
                  場所
                </span>
                <LocationDisplay
                  locationType={booking.eventLocationType}
                  location={booking.eventLocation}
                  showLink={isConfirmed}
                  iconClassName="h-4 w-4"
                  className="text-zinc-900"
                />
              </div>
            )}

            <div className="grid grid-cols-[100px_1fr] gap-2">
              <span className="flex items-center gap-1.5 text-zinc-500">
                <User className="h-3.5 w-3.5" />
                ホスト
              </span>
              <span className="text-zinc-900">{booking.hostName}</span>
            </div>

            <div className="grid grid-cols-[100px_1fr] gap-2">
              <span className="text-zinc-500">予約者</span>
              <div>
                <p className="font-medium text-zinc-900">{booking.attendeeName}</p>
                <p className="text-xs text-zinc-500">{booking.attendeeEmail}</p>
              </div>
            </div>

            {booking.notes && (
              <div className="grid grid-cols-[100px_1fr] gap-2">
                <span className="text-zinc-500">メモ</span>
                <p className="whitespace-pre-wrap text-zinc-700">{booking.notes}</p>
              </div>
            )}

            {isCancelled && booking.cancelReason && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5">
                <p className="text-xs font-medium text-rose-700">キャンセル理由</p>
                <p className="mt-1 text-sm text-rose-900">{booking.cancelReason}</p>
              </div>
            )}
          </div>

          {isRescheduleRequested && (
            <ReschedulePicker
              booking={booking}
              onRescheduled={(updated) => {
                queryClient.setQueryData(["public", "booking", uid], updated)
              }}
            />
          )}

          <div className="border-t border-zinc-100 bg-zinc-50/60 px-6 py-4">
            <div className="flex flex-wrap items-center gap-2">
              {isConfirmed && (
                <button
                  type="button"
                  onClick={() => downloadIcsFile(booking)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-zinc-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  カレンダーに追加 (.ics)
                </button>
              )}
              <button
                type="button"
                onClick={handleCopyUrl}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copied ? "コピーしました" : "予約URLをコピー"}
              </button>
              {!isCancelled && !showCancelForm && (
                <button
                  type="button"
                  onClick={() => setShowCancelForm(true)}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-rose-600 transition hover:bg-rose-50"
                >
                  予約をキャンセル
                </button>
              )}
            </div>

            {showCancelForm && !isCancelled && (
              <div className="mt-4 rounded-xl border border-rose-200 bg-white p-4">
                <p className="text-xs font-semibold text-zinc-900">予約をキャンセルしますか？</p>
                {cancelError && (
                  <div className="mt-2 flex items-center gap-1.5 text-xs text-rose-600">
                    <AlertCircle className="h-3.5 w-3.5" />
                    {cancelError}
                  </div>
                )}
                <textarea
                  rows={2}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="キャンセル理由（任意）"
                  className="mt-2 w-full rounded-lg border border-zinc-200 px-3 py-2 text-xs text-zinc-900 outline-none focus:border-zinc-900"
                />
                <div className="mt-3 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCancelForm(false)
                      setCancelError(null)
                    }}
                    className="rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100"
                  >
                    やめる
                  </button>
                  <button
                    type="button"
                    disabled={cancelMutation.isPending}
                    onClick={() => cancelMutation.mutate()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-60"
                  >
                    {cancelMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    キャンセルを確定
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="mt-6 text-center">
          <Link
            to="/"
            className="text-xs font-medium text-zinc-500 underline-offset-4 hover:text-zinc-900 hover:underline"
          >
            別の予約を作成する
          </Link>
        </div>
      </div>
    </div>
  )
}
