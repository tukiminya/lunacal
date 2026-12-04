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
  Download,
  Globe,
  Loader2,
  MapPin,
  User,
  XCircle
} from "lucide-react"
import { useEffect, useState } from "react"
import { OGP_BOOKING_CONFIRMATION_TITLE } from "../../shared/ogp.ts"
import { ReschedulePicker } from "../components/booking/ReschedulePicker.tsx"
import { LocationDisplay } from "../components/LocationDisplay.tsx"
import { Logo } from "../components/Logo.tsx"
import { ApiClientError, runApi } from "../lib/api.ts"
import { downloadIcsFile, formatDateLong, formatTimeRange } from "../lib/date.ts"

export const Route = createFileRoute("/bookings/$uid")({
  component: BookingConfirmationPage
})

function BookingConfirmationPage() {
  const { uid } = Route.useParams()
  const queryClient = useQueryClient()

  const [copied, setCopied] = useState(false)
  const [showCancelForm, setShowCancelForm] = useState(false)
  const [cancelReason, setCancelReason] = useState("")
  const [cancelError, setCancelError] = useState<string | null>(null)

  useEffect(() => {
    document.title = OGP_BOOKING_CONFIRMATION_TITLE
  }, [])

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
