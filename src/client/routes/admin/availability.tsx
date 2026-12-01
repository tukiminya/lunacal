import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { AlertCircle, Check, Globe, Loader2, Plus, Save, Trash2 } from "lucide-react"
import { useEffect, useState } from "react"
import type { AvailabilityRuleInput } from "../../../shared/schemas.ts"
import { ApiClientError, runApi } from "../../lib/api.ts"

export const Route = createFileRoute("/admin/availability")({
  component: AdminAvailabilityPage
})

const DAYS: ReadonlyArray<{ readonly dow: number; readonly label: string }> = [
  { dow: 0, label: "日曜日" },
  { dow: 1, label: "月曜日" },
  { dow: 2, label: "火曜日" },
  { dow: 3, label: "水曜日" },
  { dow: 4, label: "木曜日" },
  { dow: 5, label: "金曜日" },
  { dow: 6, label: "土曜日" }
]

interface TimeRange {
  startTime: string
  endTime: string
}

type WeeklyMap = Record<number, Array<TimeRange>>

function buildWeeklyMap(rules: ReadonlyArray<AvailabilityRuleInput>): WeeklyMap {
  const map: WeeklyMap = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] }
  for (const r of rules) {
    map[r.dayOfWeek]?.push({ startTime: r.startTime, endTime: r.endTime })
  }
  return map
}

function AdminAvailabilityPage() {
  const queryClient = useQueryClient()

  const [weekly, setWeekly] = useState<WeeklyMap>(() => buildWeeklyMap([]))
  const [rulesSaved, setRulesSaved] = useState(false)
  const [rulesError, setRulesError] = useState<string | null>(null)

  const [overrideDate, setOverrideDate] = useState("")
  const [overrideUnavailable, setOverrideUnavailable] = useState(true)
  const [overrideStart, setOverrideStart] = useState("10:00")
  const [overrideEnd, setOverrideEnd] = useState("15:00")
  const [overrideReason, setOverrideReason] = useState("")
  const [overrideError, setOverrideError] = useState<string | null>(null)

  const availQuery = useQuery({
    queryKey: ["admin", "availability"],
    queryFn: () => runApi((client) => client.admin.getAvailability())
  })

  useEffect(() => {
    if (availQuery.data) {
      setWeekly(buildWeeklyMap(availQuery.data.rules))
    }
  }, [availQuery.data])

  const saveRulesMutation = useMutation({
    mutationFn: (rules: ReadonlyArray<AvailabilityRuleInput>) =>
      runApi((client) =>
        client.admin.replaceAvailabilityRules({
          payload: { rules }
        })
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "availability"] })
      setRulesError(null)
      setRulesSaved(true)
      setTimeout(() => setRulesSaved(false), 2000)
    },
    onError: (err) => {
      setRulesError(err instanceof ApiClientError ? err.message : "保存に失敗しました。")
    }
  })

  const upsertOverrideMutation = useMutation({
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

  const deleteOverrideMutation = useMutation({
    mutationFn: (id: string) =>
      runApi((client) => client.admin.deleteDateOverride({ params: { id } })),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "availability"] })
    }
  })

  const toggleDay = (dow: number, enabled: boolean) => {
    setWeekly((prev) => ({
      ...prev,
      [dow]: enabled ? [{ startTime: "09:00", endTime: "18:00" }] : []
    }))
  }

  const updateRange = (dow: number, idx: number, field: "startTime" | "endTime", value: string) => {
    setWeekly((prev) => {
      const next = [...(prev[dow] ?? [])]
      next[idx] = { ...next[idx]!, [field]: value }
      return { ...prev, [dow]: next }
    })
  }

  const addRange = (dow: number) => {
    setWeekly((prev) => ({
      ...prev,
      [dow]: [...(prev[dow] ?? []), { startTime: "13:00", endTime: "18:00" }]
    }))
  }

  const removeRange = (dow: number, idx: number) => {
    setWeekly((prev) => ({
      ...prev,
      [dow]: (prev[dow] ?? []).filter((_, i) => i !== idx)
    }))
  }

  const handleSaveRules = () => {
    setRulesError(null)
    const flat: Array<AvailabilityRuleInput> = []
    for (const day of DAYS) {
      for (const range of weekly[day.dow] ?? []) {
        flat.push({
          dayOfWeek: day.dow,
          startTime: range.startTime,
          endTime: range.endTime
        })
      }
    }
    saveRulesMutation.mutate(flat)
  }

  const handleAddOverride = (e: React.FormEvent) => {
    e.preventDefault()
    setOverrideError(null)
    if (!overrideDate) {
      setOverrideError("日付を選択してください。")
      return
    }
    upsertOverrideMutation.mutate()
  }

  if (availQuery.isLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
      </div>
    )
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-zinc-900">受付時間</h1>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-zinc-500">
          <Globe className="h-3.5 w-3.5" />
          基準タイムゾーン: <span className="font-medium text-zinc-700">{availQuery.data?.timezone}</span>
        </p>
      </div>

      {/* Weekly Schedule */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-zinc-900">曜日ごとの基本受付時間</h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              曜日ごとに複数の時間帯（午前・午後など）を設定できます。
            </p>
          </div>
          <button
            type="button"
            disabled={saveRulesMutation.isPending}
            onClick={handleSaveRules}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:opacity-60"
          >
            {saveRulesMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : rulesSaved ? (
              <Check className="h-4 w-4 text-emerald-400" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            {rulesSaved ? "保存しました" : "変更を保存"}
          </button>
        </div>

        {rulesError && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{rulesError}</span>
          </div>
        )}

        <div className="mt-4 divide-y divide-zinc-100">
          {DAYS.map((day) => {
            const ranges = weekly[day.dow] ?? []
            const enabled = ranges.length > 0
            return (
              <div
                key={day.dow}
                className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-start"
              >
                <label className="flex w-32 shrink-0 cursor-pointer items-center gap-2.5 pt-1.5 text-sm font-medium text-zinc-800">
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => toggleDay(day.dow, e.target.checked)}
                    className="h-4 w-4 rounded accent-zinc-900"
                  />
                  <span>{day.label}</span>
                </label>

                {!enabled ? (
                  <p className="pt-1.5 text-sm text-zinc-400">受付なし</p>
                ) : (
                  <div className="flex-1 space-y-2">
                    {ranges.map((range, idx) => (
                      <div key={idx} className="flex flex-wrap items-center gap-2">
                        <input
                          type="time"
                          value={range.startTime}
                          onChange={(e) => updateRange(day.dow, idx, "startTime", e.target.value)}
                          className="rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm outline-none focus:border-zinc-900"
                        />
                        <span className="text-zinc-400">–</span>
                        <input
                          type="time"
                          value={range.endTime}
                          onChange={(e) => updateRange(day.dow, idx, "endTime", e.target.value)}
                          className="rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm outline-none focus:border-zinc-900"
                        />
                        {idx === 0 ? (
                          <button
                            type="button"
                            onClick={() => addRange(day.dow)}
                            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50"
                            title="時間帯を追加"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            追加
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => removeRange(day.dow, idx)}
                            className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-50 hover:text-rose-600"
                            title="この時間帯を削除"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </section>

      {/* Date Overrides */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xs">
        <h2 className="text-base font-semibold text-zinc-900">特定日の例外設定（休暇・特別時間）</h2>
        <p className="mt-0.5 text-xs text-zinc-500">
          特定の日付だけ終日ブロックしたり、通常とは異なる受付時間を設定できます。
        </p>

        {overrideError && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{overrideError}</span>
          </div>
        )}

        <form
          onSubmit={handleAddOverride}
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
              disabled={upsertOverrideMutation.isPending}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:opacity-60"
            >
              {upsertOverrideMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              例外を追加
            </button>
          </div>
        </form>

        <div className="mt-4">
          {(availQuery.data?.overrides.length ?? 0) === 0 ? (
            <p className="py-4 text-center text-xs text-zinc-400">特定日の例外設定はありません。</p>
          ) : (
            <div className="divide-y divide-zinc-100">
              {availQuery.data!.overrides.map((ovr) => (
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
                    onClick={() => deleteOverrideMutation.mutate(ovr.id)}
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
    </div>
  )
}
