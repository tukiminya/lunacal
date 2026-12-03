import { useMutation, useQueryClient } from "@tanstack/react-query"
import { AlertCircle, Loader2, Plus, Trash2 } from "lucide-react"
import { useState } from "react"
import type { DateOverride } from "../../../../shared/schemas.ts"
import { ApiClientError, runApi } from "../../../lib/api.ts"

export function DateOverridesSection({
  overrides
}: {
  readonly overrides: ReadonlyArray<DateOverride>
}) {
  const queryClient = useQueryClient()
  const [overrideDate, setOverrideDate] = useState("")
  const [overrideUnavailable, setOverrideUnavailable] = useState(true)
  const [overrideStart, setOverrideStart] = useState("10:00")
  const [overrideEnd, setOverrideEnd] = useState("15:00")
  const [overrideReason, setOverrideReason] = useState("")
  const [overrideError, setOverrideError] = useState<string | null>(null)

  const upsertMutation = useMutation({
    mutationFn: () =>
      runApi((client) =>
        client.admin.upsertDateOverride({
          payload: {
            date: overrideDate,
            isUnavailable: overrideUnavailable,
            startTime: overrideUnavailable ? null : overrideStart,
            endTime: overrideUnavailable ? null : overrideEnd,
            reason: overrideReason
          }
        })
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "availability"] })
      setOverrideDate("")
      setOverrideReason("")
      setOverrideError(null)
    },
    onError: (err) => {
      setOverrideError(err instanceof ApiClientError ? err.message : "追加に失敗しました。")
    }
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      runApi((client) => client.admin.deleteDateOverride({ params: { id } })),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "availability"] })
    }
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setOverrideError(null)
    if (!overrideDate) {
      setOverrideError("日付を選択してください。")
      return
    }
    upsertMutation.mutate()
  }

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xs">
      <h2 className="text-base font-semibold text-zinc-900">特定日の例外設定（休暇・特別時間）</h2>
      <p className="mt-0.5 text-xs text-zinc-500">
        全スケジュール共通で、特定の日付だけ終日ブロックしたり特別受付時間を設定できます。
      </p>

      {overrideError && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{overrideError}</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 sm:grid-cols-12"
      >
        <div className="sm:col-span-3">
          <label className="block text-xs font-medium text-zinc-700">日付</label>
          <input
            type="date"
            required
            value={overrideDate}
            onChange={(e) => setOverrideDate(e.target.value)}
            className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-zinc-900"
          />
        </div>

        <div className="sm:col-span-3">
          <label className="block text-xs font-medium text-zinc-700">設定</label>
          <select
            value={overrideUnavailable ? "unavailable" : "custom"}
            onChange={(e) => setOverrideUnavailable(e.target.value === "unavailable")}
            className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-zinc-900"
          >
            <option value="unavailable">終日受付不可</option>
            <option value="custom">特別受付時間</option>
          </select>
        </div>

        {!overrideUnavailable ? (
          <div className="flex items-end gap-1.5 sm:col-span-3">
            <div className="flex-1">
              <label className="block text-xs font-medium text-zinc-700">開始</label>
              <input
                type="time"
                value={overrideStart}
                onChange={(e) => setOverrideStart(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-zinc-900"
              />
            </div>
            <span className="pb-2 text-zinc-400">–</span>
            <div className="flex-1">
              <label className="block text-xs font-medium text-zinc-700">終了</label>
              <input
                type="time"
                value={overrideEnd}
                onChange={(e) => setOverrideEnd(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-zinc-900"
              />
            </div>
          </div>
        ) : (
          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-zinc-700">メモ（任意）</label>
            <input
              type="text"
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              placeholder="祝日・休暇など"
              className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-zinc-900"
            />
          </div>
        )}

        <div className="flex items-end sm:col-span-3">
          <button
            type="submit"
            disabled={upsertMutation.isPending}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:opacity-60"
          >
            {upsertMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            例外を追加
          </button>
        </div>
      </form>

      <div className="mt-4">
        {overrides.length === 0 ? (
          <p className="py-4 text-center text-xs text-zinc-400">特定日の例外設定はありません。</p>
        ) : (
          <div className="divide-y divide-zinc-100">
            {overrides.map((ovr) => (
              <div key={ovr.id} className="flex items-center justify-between py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono font-medium text-zinc-900">{ovr.date}</span>
                  {ovr.isUnavailable ? (
                    <span className="rounded-md bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">
                      終日受付不可
                    </span>
                  ) : (
                    <span className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
                      {ovr.startTime} – {ovr.endTime}
                    </span>
                  )}
                  {ovr.reason && <span className="text-xs text-zinc-500">{ovr.reason}</span>}
                </div>
                <button
                  type="button"
                  onClick={() => deleteMutation.mutate(ovr.id)}
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-50 hover:text-rose-600"
                  title="削除"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
