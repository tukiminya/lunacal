import { AlertCircle, Loader2, X } from "lucide-react"
import { useState } from "react"
import {
  MAX_DURATION_MINUTES,
  MAX_DURATION_OPTIONS,
  MIN_DURATION_MINUTES
} from "../../../../shared/duration.ts"
import type { AvailabilityScheduleItem, EventType } from "../../../../shared/schemas.ts"
import { EventTypeDurationField } from "./EventTypeDurationField.tsx"
import { EventTypeLocationField } from "./EventTypeLocationField.tsx"
import { COLOR_PRESETS, type EventTypeFormState, slugify } from "./types.ts"

export function EventTypeFormModal({
  editing,
  initialForm,
  schedules,
  isSaving,
  serverError,
  onClose,
  onSubmit
}: {
  readonly editing: EventType | null
  readonly initialForm: EventTypeFormState
  readonly schedules: ReadonlyArray<AvailabilityScheduleItem>
  readonly isSaving: boolean
  readonly serverError: string | null
  readonly onClose: () => void
  readonly onSubmit: (payload: EventTypeFormState) => void
}) {
  const [form, setForm] = useState<EventTypeFormState>(initialForm)
  const [useDynamicDuration, setUseDynamicDuration] = useState(
    initialForm.durationOptions.length >= 2
  )
  const [customDurationInput, setCustomDurationInput] = useState("")
  const [localError, setLocalError] = useState<string | null>(null)

  const displayError = localError ?? serverError

  const handleToggleDynamicMode = (enabled: boolean) => {
    setUseDynamicDuration(enabled)
    setLocalError(null)
    if (!enabled) {
      setForm((prev) => ({ ...prev, durationOptions: [] }))
      return
    }
    setForm((prev) => {
      if (prev.durationOptions.length >= 2) return prev
      const initial = Array.from(new Set([15, 30, 60, prev.durationMinutes]))
        .filter((n) => Number.isInteger(n) && n >= MIN_DURATION_MINUTES && n <= MAX_DURATION_MINUTES)
        .sort((a, b) => a - b)
      return {
        ...prev,
        durationOptions: initial,
        durationMinutes: initial.includes(prev.durationMinutes)
          ? prev.durationMinutes
          : (initial[0] ?? 30)
      }
    })
  }

  const handleToggleDurationOption = (minutes: number) => {
    setForm((prev) => {
      const exists = prev.durationOptions.includes(minutes)
      let next: Array<number>
      if (exists) {
        next = prev.durationOptions.filter((m) => m !== minutes)
      } else {
        if (prev.durationOptions.length >= MAX_DURATION_OPTIONS) return prev
        next = [...prev.durationOptions, minutes].sort((a, b) => a - b)
      }
      const nextDefault =
        next.length === 0
          ? prev.durationMinutes
          : next.includes(prev.durationMinutes)
            ? prev.durationMinutes
            : next[0]!
      return { ...prev, durationOptions: next, durationMinutes: nextDefault }
    })
  }

  const handleAddCustomDuration = () => {
    const val = Number(customDurationInput.trim())
    if (!Number.isInteger(val) || val < MIN_DURATION_MINUTES || val > MAX_DURATION_MINUTES) {
      setLocalError(
        `カスタム所要時間は${MIN_DURATION_MINUTES}〜${MAX_DURATION_MINUTES}分の整数で入力してください。`
      )
      return
    }
    if (form.durationOptions.length >= MAX_DURATION_OPTIONS && !form.durationOptions.includes(val)) {
      setLocalError(`選択可能な所要時間は最大${MAX_DURATION_OPTIONS}個までです。`)
      return
    }
    setLocalError(null)
    setCustomDurationInput("")
    setForm((prev) => {
      const next = Array.from(new Set([...prev.durationOptions, val])).sort((a, b) => a - b)
      return {
        ...prev,
        durationOptions: next,
        durationMinutes: next.includes(prev.durationMinutes) ? prev.durationMinutes : next[0]!
      }
    })
  }

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setLocalError(null)
    if (useDynamicDuration && form.durationOptions.length < 2) {
      setLocalError("Dynamic 所要時間を有効にする場合は、2つ以上の所要時間を選択してください。")
      return
    }
    onSubmit({
      ...form,
      durationOptions: useDynamicDuration ? form.durationOptions : []
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-zinc-900/40 p-4 backdrop-blur-[1px]">
      <div className="my-8 w-full max-w-xl rounded-2xl border border-zinc-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-zinc-100 px-6 py-4">
          <h2 className="text-base font-bold text-zinc-900">
            {editing ? "予約メニューを編集" : "新しい予約メニュー"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="space-y-4 p-6">
          {displayError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{displayError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-zinc-700">タイトル *</label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => {
                  const title = e.target.value
                  setForm((prev) => ({
                    ...prev,
                    title,
                    slug: !editing && !prev.slug ? slugify(title) : prev.slug
                  }))
                }}
                placeholder="30分 オンラインミーティング"
                className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700">URLスラッグ *</label>
              <input
                type="text"
                required
                value={form.slug}
                onChange={(e) => setForm((prev) => ({ ...prev, slug: e.target.value }))}
                placeholder="30min-meeting"
                className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm outline-none focus:border-zinc-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700">説明</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="ミーティングの目的や内容を入力"
              className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-900"
            />
          </div>

          <EventTypeLocationField
            locationType={form.locationType}
            location={form.location}
            onChangeType={(nextType) =>
              setForm((prev) => ({
                ...prev,
                locationType: nextType,
                location:
                  nextType === "google_meet"
                    ? ""
                    : nextType === "url" && !/^https?:\/\//i.test(prev.location.trim())
                      ? ""
                      : prev.location
              }))
            }
            onChangeLocation={(location) => setForm((prev) => ({ ...prev, location }))}
          />

          <EventTypeDurationField
            useDynamicDuration={useDynamicDuration}
            durationMinutes={form.durationMinutes}
            durationOptions={form.durationOptions}
            customDurationInput={customDurationInput}
            onToggleDynamicMode={handleToggleDynamicMode}
            onChangeDurationMinutes={(durationMinutes) =>
              setForm((prev) => ({ ...prev, durationMinutes }))
            }
            onToggleDurationOption={handleToggleDurationOption}
            onChangeCustomInput={setCustomDurationInput}
            onAddCustomDuration={handleAddCustomDuration}
          />

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-zinc-700">開始間隔 (分)</label>
              <input
                type="number"
                min={5}
                max={240}
                required
                value={form.slotIntervalMinutes}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, slotIntervalMinutes: Number(e.target.value) }))
                }
                className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700">最大受付 (日先)</label>
              <input
                type="number"
                min={1}
                max={365}
                required
                value={form.maxDaysAhead}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, maxDaysAhead: Number(e.target.value) }))
                }
                className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700">前バッファ (分)</label>
              <input
                type="number"
                min={0}
                max={240}
                required
                value={form.bufferBeforeMinutes}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, bufferBeforeMinutes: Number(e.target.value) }))
                }
                className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700">後バッファ (分)</label>
              <input
                type="number"
                min={0}
                max={240}
                required
                value={form.bufferAfterMinutes}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, bufferAfterMinutes: Number(e.target.value) }))
                }
                className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700">最短受付 (分前)</label>
              <input
                type="number"
                min={0}
                max={43200}
                required
                value={form.minNoticeMinutes}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, minNoticeMinutes: Number(e.target.value) }))
                }
                className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700">
              使用する受付時間スケジュール
            </label>
            <select
              value={form.availabilityScheduleId}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, availabilityScheduleId: e.target.value }))
              }
              className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-900"
            >
              {schedules.length === 0 ? (
                <option value={form.availabilityScheduleId}>基本スケジュール</option>
              ) : (
                schedules.map((sched) => (
                  <option key={sched.id} value={sched.id}>
                    {sched.name}
                    {sched.isDefault ? "（デフォルト）" : ""}
                  </option>
                ))
              )}
            </select>
            <p className="mt-1 text-[11px] text-zinc-500">
              「受付時間」ページで作成した複数のスケジュールから選択できます。
            </p>
          </div>

          <div>
            <span className="block text-xs font-medium text-zinc-700">予約可能な曜日区分</span>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, allowWeekends: false }))}
                className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                  !form.allowWeekends
                    ? "border-zinc-900 bg-zinc-900 text-white"
                    : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                }`}
              >
                <p className="font-semibold">平日限定</p>
                <p className={`mt-0.5 ${!form.allowWeekends ? "text-zinc-300" : "text-zinc-500"}`}>
                  月〜金のみ予約可能
                </p>
              </button>
              <button
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, allowWeekends: true }))}
                className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                  form.allowWeekends
                    ? "border-zinc-900 bg-zinc-900 text-white"
                    : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                }`}
              >
                <p className="font-semibold">休日も予約可</p>
                <p className={`mt-0.5 ${form.allowWeekends ? "text-zinc-300" : "text-zinc-500"}`}>
                  土日も含めて予約可能
                </p>
              </button>
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-zinc-700">予約の確定方式</span>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, requiresApproval: false }))}
                className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                  !form.requiresApproval
                    ? "border-zinc-900 bg-zinc-900 text-white"
                    : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                }`}
              >
                <p className="font-semibold">即時確定</p>
                <p
                  className={`mt-0.5 ${!form.requiresApproval ? "text-zinc-300" : "text-zinc-500"}`}
                >
                  申込と同時に予約が確定します
                </p>
              </button>
              <button
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, requiresApproval: true }))}
                className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                  form.requiresApproval
                    ? "border-zinc-900 bg-zinc-900 text-white"
                    : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                }`}
              >
                <p className="font-semibold">承認制（Approved 待ち）</p>
                <p
                  className={`mt-0.5 ${form.requiresApproval ? "text-zinc-300" : "text-zinc-500"}`}
                >
                  管理画面で承認すると予約確定します
                </p>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <div>
              <span className="block text-xs font-medium text-zinc-700">アクセントカラー</span>
              <div className="mt-1.5 flex items-center gap-2">
                {COLOR_PRESETS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, color: c }))}
                    className={`h-6 w-6 rounded-full transition ${
                      form.color === c ? "ring-2 ring-zinc-900 ring-offset-2" : ""
                    }`}
                    style={{ backgroundColor: c }}
                    aria-label={c}
                  />
                ))}
              </div>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-zinc-800">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm((prev) => ({ ...prev, isActive: e.target.checked }))}
                className="h-4 w-4 rounded accent-zinc-900"
              />
              公開して予約を受け付ける
            </label>
          </div>

          <div className="flex justify-end gap-2 border-t border-zinc-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-4 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100"
            >
              キャンセル
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-5 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editing ? "保存する" : "作成する"}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
