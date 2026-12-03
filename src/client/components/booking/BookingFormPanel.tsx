import { AlertCircle, ArrowLeft, Loader2 } from "lucide-react"
import { TurnstileWidget } from "./TurnstileWidget.tsx"

interface BookingFormPanelProps {
  readonly requiresApproval: boolean
  readonly formError: string | null
  readonly attendeeName: string
  readonly attendeeEmail: string
  readonly notes: string
  readonly isSubmitting: boolean
  readonly turnstileSiteKey: string | null
  readonly turnstileToken: string | null
  readonly turnstileResetKey: number
  readonly onTurnstileVerify: (token: string) => void
  readonly onTurnstileExpire: () => void
  readonly onTurnstileError: () => void
  readonly onChangeAttendeeName: (value: string) => void
  readonly onChangeAttendeeEmail: (value: string) => void
  readonly onChangeNotes: (value: string) => void
  readonly onBack: () => void
  readonly onSubmit: (e: React.FormEvent) => void
}

export function BookingFormPanel({
  requiresApproval,
  formError,
  attendeeName,
  attendeeEmail,
  notes,
  isSubmitting,
  turnstileSiteKey,
  turnstileToken,
  turnstileResetKey,
  onTurnstileVerify,
  onTurnstileExpire,
  onTurnstileError,
  onChangeAttendeeName,
  onChangeAttendeeEmail,
  onChangeNotes,
  onBack,
  onSubmit
}: BookingFormPanelProps) {
  const requiresTurnstile = Boolean(turnstileSiteKey)
  const submitDisabled = isSubmitting || (requiresTurnstile && !turnstileToken)
  return (
    <section className="p-6 sm:p-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-zinc-900">予約者情報の入力</h2>
          <p className="mt-0.5 text-xs text-zinc-500">
            {requiresApproval
              ? "必要事項をご入力のうえ予約を申し込んでください（ホストの承認後に確定します）。"
              : "必要事項をご入力のうえ予約を確定してください。"}
          </p>
        </div>
        <button
          type="button"
          onClick={onBack}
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

      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor="attendee-name" className="block text-sm font-medium text-zinc-800">
            お名前 <span className="text-rose-500">*</span>
          </label>
          <input
            id="attendee-name"
            type="text"
            required
            maxLength={120}
            value={attendeeName}
            onChange={(e) => onChangeAttendeeName(e.target.value)}
            placeholder="山田 太郎"
            className="mt-1.5 w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm text-zinc-900 outline-none transition focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10"
          />
        </div>

        <div>
          <label htmlFor="attendee-email" className="block text-sm font-medium text-zinc-800">
            メールアドレス <span className="text-rose-500">*</span>
          </label>
          <input
            id="attendee-email"
            type="email"
            required
            maxLength={254}
            value={attendeeEmail}
            onChange={(e) => onChangeAttendeeEmail(e.target.value)}
            placeholder="taro@example.com"
            className="mt-1.5 w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm text-zinc-900 outline-none transition focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10"
          />
        </div>

        <div>
          <label htmlFor="attendee-notes" className="block text-sm font-medium text-zinc-800">
            事前メモ・ご相談内容（任意）
          </label>
          <textarea
            id="attendee-notes"
            rows={4}
            maxLength={2000}
            value={notes}
            onChange={(e) => onChangeNotes(e.target.value)}
            placeholder="当日お話ししたい内容や背景などがあればご記入ください。"
            className="mt-1.5 w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm text-zinc-900 outline-none transition focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10"
          />
        </div>

        {turnstileSiteKey && (
          <TurnstileWidget
            siteKey={turnstileSiteKey}
            resetKey={turnstileResetKey}
            onVerify={onTurnstileVerify}
            onExpire={onTurnstileExpire}
            onError={onTurnstileError}
          />
        )}

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onBack}
            className="rounded-lg px-4 py-2 text-sm font-medium text-zinc-600 transition hover:bg-zinc-100"
          >
            戻る
          </button>
          <button
            type="submit"
            disabled={submitDisabled}
            className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {requiresApproval ? "予約を申し込む（承認待ち）" : "予約を確定する"}
          </button>
        </div>
      </form>
    </section>
  )
}
