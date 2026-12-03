import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { AlertCircle, Globe, Loader2 } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { recommendTimeSlots } from "../../../shared/recommend.ts"
import type { BookingDetail, TimeSlot } from "../../../shared/schemas.ts"
import { ApiClientError, runApi } from "../../lib/api.ts"
import {
  formatDateLong,
  formatTime,
  formatTimeRange,
  formatYm,
  formatYmdLabel,
  getBrowserTimezone,
  getTimezoneOptions,
  getTodayYmdInTz
} from "../../lib/date.ts"
import { MonthCalendarGrid } from "./MonthCalendarGrid.tsx"
import { RecommendedCornerMark } from "./RecommendedCornerMark.tsx"

interface ReschedulePickerProps {
  readonly booking: BookingDetail
  readonly onRescheduled: (updated: BookingDetail) => void
}

export function ReschedulePicker({ booking, onRescheduled }: ReschedulePickerProps) {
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

  const recommendedStartSet = useMemo(
    () =>
      new Set(
        recommendTimeSlots(slotsQuery.data?.slots ?? [], {
          timeZone: slotsQuery.data?.hostTimezone ?? booking.hostTimezone
        })
      ),
    [slotsQuery.data?.slots, slotsQuery.data?.hostTimezone, booking.hostTimezone]
  )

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
        <MonthCalendarGrid
          viewYear={viewYear}
          viewMonth={viewMonth}
          canGoPrevMonth={canGoPrevMonth}
          onPrevMonth={handlePrevMonth}
          onNextMonth={handleNextMonth}
          availableDateSet={availableDateSet}
          recommendedDates={datesQuery.data?.recommendedDates}
          selectedDate={selectedDate}
          todayYmd={todayYmd}
          onSelectDate={(ymd) => {
            setSelectedDate(ymd)
            setSelectedSlot(null)
          }}
          isLoading={datesQuery.isLoading}
          emptyMessage="この月に予約可能な枠はありません。"
          compact
        />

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
                const isRecommended = recommendedStartSet.has(slot.startAt)
                return (
                  <button
                    key={slot.startAt}
                    type="button"
                    onClick={() => {
                      setRescheduleError(null)
                      setSelectedSlot(slot)
                    }}
                    className={`relative flex w-full items-center justify-center overflow-hidden rounded-lg border px-3 py-2 text-xs font-medium transition ${
                      isChosen
                        ? "border-zinc-900 bg-zinc-900 text-white"
                        : "border-zinc-200 bg-white text-zinc-900 hover:border-zinc-900"
                    }`}
                  >
                    <span>{formatTime(slot.startAt, timezone, use24h)}</span>
                    {isRecommended && (
                      <RecommendedCornerMark className="pointer-events-none absolute top-0 right-0 size-3.5" />
                    )}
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
