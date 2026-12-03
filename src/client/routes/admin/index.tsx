import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import {
  AlertCircle,
  Calendar,
  CalendarSync,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  Mail,
  MessageSquare,
  XCircle
} from "lucide-react"
import { useState } from "react"
import type { BookingDetail, BookingFilter, BookingStatus } from "../../../shared/schemas.ts"
import { LocationDisplay } from "../../components/LocationDisplay.tsx"
import { ApiClientError, runApi } from "../../lib/api.ts"
import { formatDateLong, formatTimeRange } from "../../lib/date.ts"

export const Route = createFileRoute("/admin/")({
  component: AdminBookingsPage
})

const FILTERS: ReadonlyArray<{ readonly value: BookingFilter; readonly label: string }> = [
  { value: "upcoming", label: "今後の予約" },
  { value: "pending", label: "承認待ち" },
  { value: "reschedule_requested", label: "リスケ依頼中" },
  { value: "past", label: "過去の予約" },
  { value: "cancelled", label: "キャンセル済み" },
  { value: "all", label: "すべて" }
]

const STATUS_BADGE: Record<BookingStatus, { readonly label: string; readonly className: string }> = {
  pending: {
    label: "承認待ち",
    className: "bg-amber-50 text-amber-700 ring-1 ring-amber-200"
  },
  confirmed: {
    label: "確定",
    className: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
  },
  reschedule_requested: {
    label: "リスケ依頼中",
    className: "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200"
  },
  cancelled: {
    label: "キャンセル済み",
    className: "bg-rose-50 text-rose-700 ring-1 ring-rose-200"
  }
}

function AdminBookingsPage() {
  const queryClient = useQueryClient()
  const [filter, setFilter] = useState<BookingFilter>("upcoming")
  const [pageError, setPageError] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const [cancellingBooking, setCancellingBooking] = useState<BookingDetail | null>(null)
  const [cancelReason, setCancelReason] = useState("")
  const [cancelError, setCancelError] = useState<string | null>(null)

  const [reschedulingBooking, setReschedulingBooking] = useState<BookingDetail | null>(null)
  const [rescheduleReason, setRescheduleReason] = useState("")
  const [rescheduleError, setRescheduleError] = useState<string | null>(null)

  const bookingsQuery = useQuery({
    queryKey: ["admin", "bookings", filter],
    queryFn: () =>
      runApi((client) =>
        client.admin.listBookings({
          query: { filter }
        })
      )
  })

  const approveMutation = useMutation({
    mutationFn: (id: string) =>
      runApi((client) =>
        client.admin.approveBooking({
          params: { id }
        })
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "bookings"] })
      setPageError(null)
    },
    onError: (err) => {
      setPageError(err instanceof ApiClientError ? err.message : "承認に失敗しました。")
    }
  })

  const requestRescheduleMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      runApi((client) =>
        client.admin.requestRescheduleBooking({
          params: { id },
          payload: { reason }
        })
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "bookings"] })
      setReschedulingBooking(null)
      setRescheduleReason("")
      setRescheduleError(null)
      setPageError(null)
    },
    onError: (err) => {
      setRescheduleError(
        err instanceof ApiClientError ? err.message : "リスケ依頼の送信に失敗しました。"
      )
    }
  })

  const cancelMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      runApi((client) =>
        client.admin.cancelBooking({
          params: { id },
          payload: { reason }
        })
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "bookings"] })
      setCancellingBooking(null)
      setCancelReason("")
      setCancelError(null)
      setPageError(null)
    },
    onError: (err) => {
      setCancelError(err instanceof ApiClientError ? err.message : "キャンセルに失敗しました。")
    }
  })

  const handleCopyBookingUrl = async (booking: BookingDetail) => {
    try {
      const url = `${window.location.origin}/bookings/${booking.uid}`
      await navigator.clipboard.writeText(url)
      setCopiedId(booking.id)
      setTimeout(() => setCopiedId(null), 2000)
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900">予約一覧</h1>
          <p className="mt-1 text-sm text-zinc-500">
            予約の承認・リスケ依頼・キャンセルを管理できます。
          </p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="mt-6 flex flex-wrap gap-1.5 border-b border-zinc-200 pb-3">
        {FILTERS.map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => setFilter(item.value)}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${
              filter === item.value
                ? "bg-zinc-900 text-white"
                : "text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {pageError && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{pageError}</span>
        </div>
      )}

      {/* Bookings List */}
      <div className="mt-6">
        {bookingsQuery.isLoading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
          </div>
        ) : bookingsQuery.error ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
            予約一覧の取得に失敗しました。
          </div>
        ) : (bookingsQuery.data?.length ?? 0) === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-300 bg-white px-6 py-14 text-center">
            <Calendar className="mx-auto h-8 w-8 text-zinc-300" />
            <p className="mt-3 text-sm font-medium text-zinc-700">該当する予約はありません</p>
            <p className="mt-1 text-xs text-zinc-500">
              公開ページのリンクを共有して予約を受け付けましょう。
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {bookingsQuery.data!.map((booking) => {
              const badge = STATUS_BADGE[booking.status]
              const isPending = booking.status === "pending"
              const isConfirmed = booking.status === "confirmed"
              const isRescheduleRequested = booking.status === "reschedule_requested"
              const isCancelled = booking.status === "cancelled"
              const isApprovingThis =
                approveMutation.isPending && approveMutation.variables === booking.id

              return (
                <div
                  key={booking.id}
                  className={`rounded-2xl border bg-white p-5 shadow-2xs ${
                    isPending
                      ? "border-amber-200/90"
                      : isRescheduleRequested
                        ? "border-indigo-200/90"
                        : "border-zinc-200"
                  }`}
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        <h2 className="text-base font-semibold text-zinc-900">
                          {booking.eventTitle}
                        </h2>
                        <span className="text-xs text-zinc-400">({booking.eventDurationMinutes}分)</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-zinc-700">
                        <span
                          className={`inline-flex items-center gap-1.5 font-medium ${
                            isRescheduleRequested ? "text-zinc-400 line-through" : ""
                          }`}
                        >
                          <Clock className="h-3.5 w-3.5 text-zinc-400" />
                          {formatDateLong(booking.startAt, booking.hostTimezone)}{" "}
                          {formatTimeRange(booking.startAt, booking.endAt, booking.hostTimezone, true)}
                        </span>
                        <span className="text-xs text-zinc-400">({booking.hostTimezone})</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-zinc-600">
                        <span className="font-medium text-zinc-900">{booking.attendeeName}</span>
                        <a
                          href={`mailto:${booking.attendeeEmail}`}
                          className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-900"
                        >
                          <Mail className="h-3.5 w-3.5" />
                          {booking.attendeeEmail}
                        </a>
                      </div>

                      {(booking.eventLocationType === "google_meet" || booking.eventLocation) && (
                        <div className="text-xs text-zinc-600">
                          <LocationDisplay
                            locationType={booking.eventLocationType}
                            location={booking.eventLocation}
                            showLink
                          />
                        </div>
                      )}

                      {booking.notes && (
                        <div className="flex items-start gap-1.5 rounded-lg bg-zinc-50 px-3 py-2 text-xs text-zinc-600">
                          <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400" />
                          <p className="whitespace-pre-wrap">{booking.notes}</p>
                        </div>
                      )}

                      {isRescheduleRequested && (
                        <div className="rounded-lg border border-indigo-200/80 bg-indigo-50/60 px-3 py-2 text-xs text-indigo-900">
                          <p className="font-medium">
                            相手の日程再選択を待っています（リスケ用URLを共有してください）
                          </p>
                          {booking.rescheduleReason && (
                            <p className="mt-1 whitespace-pre-wrap text-indigo-800">
                              メッセージ: {booking.rescheduleReason}
                            </p>
                          )}
                        </div>
                      )}

                      {isCancelled && booking.cancelReason && (
                        <p className="text-xs text-rose-600">
                          キャンセル理由 ({booking.cancelledBy === "host" ? "ホスト" : "予約者"}):{" "}
                          {booking.cancelReason}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {isPending && (
                        <button
                          type="button"
                          disabled={isApprovingThis}
                          onClick={() => approveMutation.mutate(booking.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-emerald-700 disabled:opacity-60"
                        >
                          {isApprovingThis ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          承認する
                        </button>
                      )}

                      {(isPending || isConfirmed) && (
                        <button
                          type="button"
                          onClick={() => {
                            setReschedulingBooking(booking)
                            setRescheduleReason("")
                            setRescheduleError(null)
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/60 px-3 py-1.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100/70"
                        >
                          <CalendarSync className="h-3.5 w-3.5" />
                          リスケ依頼
                        </button>
                      )}

                      {isRescheduleRequested && (
                        <button
                          type="button"
                          onClick={() => handleCopyBookingUrl(booking)}
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/60 px-3 py-1.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100/70"
                        >
                          {copiedId === booking.id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          {copiedId === booking.id ? "コピー済" : "リスケURLコピー"}
                        </button>
                      )}

                      <Link
                        to="/bookings/$uid"
                        params={{ uid: booking.uid }}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50"
                      >
                        詳細
                        <ExternalLink className="h-3 w-3" />
                      </Link>

                      {!isCancelled && (
                        <button
                          type="button"
                          onClick={() => {
                            setCancellingBooking(booking)
                            setCancelReason("")
                            setCancelError(null)
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-600 transition hover:bg-rose-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          キャンセル
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Request Reschedule Modal */}
      {reschedulingBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <h2 className="text-base font-bold text-zinc-900">日程変更（リスケ）を依頼しますか？</h2>
            <p className="mt-1.5 text-sm text-zinc-600">
              {reschedulingBooking.attendeeName} さん — {reschedulingBooking.eventTitle}
            </p>
            <p className="text-xs text-zinc-500">
              {formatDateLong(reschedulingBooking.startAt, reschedulingBooking.hostTimezone)}{" "}
              {formatTimeRange(
                reschedulingBooking.startAt,
                reschedulingBooking.endAt,
                reschedulingBooking.hostTimezone,
                true
              )}
            </p>
            <p className="mt-2 rounded-lg bg-zinc-50 px-3 py-2 text-xs text-zinc-600">
              キャンセル扱いにはならず、予約ページ（<code className="font-mono">/bookings/{reschedulingBooking.uid}</code>）から相手が新しい日時を選び直せる状態になります。
            </p>

            {rescheduleError && (
              <div className="mt-3 flex items-center gap-1.5 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                {rescheduleError}
              </div>
            )}

            <div className="mt-4">
              <label className="block text-xs font-medium text-zinc-700">
                相手へのメッセージ（任意）
              </label>
              <textarea
                rows={3}
                maxLength={500}
                value={rescheduleReason}
                onChange={(e) => setRescheduleReason(e.target.value)}
                placeholder="あいにくこの時間帯に別予定が入ってしまいました。別の日時をお選びいただけますでしょうか。"
                className="mt-1.5 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-900"
              />
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReschedulingBooking(null)}
                className="rounded-lg px-4 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100"
              >
                閉じる
              </button>
              <button
                type="button"
                disabled={requestRescheduleMutation.isPending}
                onClick={() =>
                  requestRescheduleMutation.mutate({
                    id: reschedulingBooking.id,
                    reason: rescheduleReason
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {requestRescheduleMutation.isPending && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                リスケを依頼する
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Confirmation Modal */}
      {cancellingBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <h2 className="text-base font-bold text-zinc-900">予約をキャンセルしますか？</h2>
            <p className="mt-1.5 text-sm text-zinc-600">
              {cancellingBooking.attendeeName} さん — {cancellingBooking.eventTitle}
            </p>
            <p className="text-xs text-zinc-500">
              {formatDateLong(cancellingBooking.startAt, cancellingBooking.hostTimezone)}{" "}
              {formatTimeRange(
                cancellingBooking.startAt,
                cancellingBooking.endAt,
                cancellingBooking.hostTimezone,
                true
              )}
            </p>

            {cancelError && (
              <div className="mt-3 flex items-center gap-1.5 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                {cancelError}
              </div>
            )}

            <div className="mt-4">
              <label className="block text-xs font-medium text-zinc-700">
                キャンセル理由（任意）
              </label>
              <textarea
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="日程変更をお願いしたいため など"
                className="mt-1.5 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-900"
              />
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancellingBooking(null)}
                className="rounded-lg px-4 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100"
              >
                閉じる
              </button>
              <button
                type="button"
                disabled={cancelMutation.isPending}
                onClick={() =>
                  cancelMutation.mutate({ id: cancellingBooking.id, reason: cancelReason })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {cancelMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                キャンセル確定
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
