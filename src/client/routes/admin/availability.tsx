import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import {
  AlertCircle,
  Check,
  Copy,
  Globe,
  Loader2,
  Plus,
  Save,
  Star,
  Trash2,
  X
} from "lucide-react"
import { useEffect, useState } from "react"
import type { AvailabilityRuleInput } from "../../../shared/schemas.ts"
import { ApiClientError, runApi } from "../../lib/api.ts"

export const Route = createFileRoute("/admin/availability")({
  component: AdminAvailabilityPage
})

const DAYS: ReadonlyArray<{
  readonly dow: number
  readonly label: string
  readonly short: string
}> = [
  { dow: 0, label: "日曜日", short: "日" },
  { dow: 1, label: "月曜日", short: "月" },
  { dow: 2, label: "火曜日", short: "火" },
  { dow: 3, label: "水曜日", short: "水" },
  { dow: 4, label: "木曜日", short: "木" },
  { dow: 5, label: "金曜日", short: "金" },
  { dow: 6, label: "土曜日", short: "土" }
]

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6] as const
const WEEKDAYS = [1, 2, 3, 4, 5] as const
const WEEKENDS = [0, 6] as const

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

function cloneRanges(ranges: ReadonlyArray<TimeRange>): Array<TimeRange> {
  return ranges.map((r) => ({ startTime: r.startTime, endTime: r.endTime }))
}

function formatDayNames(days: ReadonlyArray<number>): string {
  const ordered = DAYS.filter((d) => days.includes(d.dow)).map((d) => d.short)
  return ordered.join("・")
}

function AdminAvailabilityPage() {
  const queryClient = useQueryClient()

  const [selectedScheduleId, setSelectedScheduleId] = useState<string | null>(null)
  const [scheduleName, setScheduleName] = useState("")
  const [weekly, setWeekly] = useState<WeeklyMap>(() => buildWeeklyMap([]))
  const [rulesSaved, setRulesSaved] = useState(false)
  const [rulesError, setRulesError] = useState<string | null>(null)
  const [bulkNotice, setBulkNotice] = useState<string | null>(null)

  // New schedule inline form
  const [creatingSchedule, setCreatingSchedule] = useState(false)
  const [newScheduleName, setNewScheduleName] = useState("")
  const [scheduleError, setScheduleError] = useState<string | null>(null)

  // Bulk apply panel state
  const [bulkRanges, setBulkRanges] = useState<Array<TimeRange>>([
    { startTime: "09:00", endTime: "18:00" }
  ])
  const [bulkTargetDays, setBulkTargetDays] = useState<Array<number>>([...WEEKDAYS])

  // Per-day copy popover state
  const [copySourceDow, setCopySourceDow] = useState<number | null>(null)
  const [copyTargetDays, setCopyTargetDays] = useState<Array<number>>([])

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

  const schedules = availQuery.data?.schedules ?? []
  const activeSchedule =
    schedules.find((s) => s.id === selectedScheduleId) ??
    schedules.find((s) => s.isDefault) ??
    schedules[0] ??
    null

  useEffect(() => {
    if (!activeSchedule) return
    if (selectedScheduleId !== activeSchedule.id) {
      setSelectedScheduleId(activeSchedule.id)
    }
    setScheduleName(activeSchedule.name)
    setWeekly(buildWeeklyMap(activeSchedule.rules))
    setCopySourceDow(null)
    setBulkNotice(null)
    setRulesError(null)
  }, [activeSchedule?.id, activeSchedule?.updatedAt])

  const createScheduleMutation = useMutation({
    mutationFn: (name: string) =>
      runApi((client) =>
        client.admin.createAvailabilitySchedule({
          payload: { name }
        })
      ),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["admin", "availability"] })
      setSelectedScheduleId(created.id)
      setNewScheduleName("")
      setCreatingSchedule(false)
      setScheduleError(null)
    },
    onError: (err) => {
      setScheduleError(err instanceof ApiClientError ? err.message : "スケジュールの作成に失敗しました。")
    }
  })

  const updateScheduleMutation = useMutation({
    mutationFn: ({ id, name, isDefault }: { id: string; name?: string; isDefault?: boolean }) =>
      runApi((client) =>
        client.admin.updateAvailabilitySchedule({
          params: { id },
          payload: { name, isDefault }
        })
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "availability"] })
      setScheduleError(null)
    },
    onError: (err) => {
      setScheduleError(err instanceof ApiClientError ? err.message : "スケジュールの更新に失敗しました。")
    }
  })

  const deleteScheduleMutation = useMutation({
    mutationFn: (id: string) =>
      runApi((client) => client.admin.deleteAvailabilitySchedule({ params: { id } })),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "availability"] })
      setSelectedScheduleId(null)
      setScheduleError(null)
    },
    onError: (err) => {
      setScheduleError(err instanceof ApiClientError ? err.message : "スケジュールの削除に失敗しました。")
    }
  })

  const saveRulesMutation = useMutation({
    mutationFn: async ({
      scheduleId,
      name,
      originalName,
      rules
    }: {
      scheduleId: string
      name: string
      originalName: string
      rules: ReadonlyArray<AvailabilityRuleInput>
    }) => {
      const trimmedName = name.trim()
      if (trimmedName && trimmedName !== originalName) {
        await runApi((client) =>
          client.admin.updateAvailabilitySchedule({
            params: { id: scheduleId },
            payload: { name: trimmedName }
          })
        )
      }
      return runApi((client) =>
        client.admin.replaceScheduleRules({
          params: { id: scheduleId },
          payload: { rules }
        })
      )
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "availability"] })
      setRulesError(null)
      setBulkNotice(null)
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

  const toggleBulkTargetDay = (dow: number) => {
    setBulkTargetDays((prev) =>
      prev.includes(dow) ? prev.filter((d) => d !== dow) : [...prev, dow]
    )
  }

  const updateBulkRange = (idx: number, field: "startTime" | "endTime", value: string) => {
    setBulkRanges((prev) => {
      const next = [...prev]
      next[idx] = { ...next[idx]!, [field]: value }
      return next
    })
  }

  const addBulkRange = () => {
    setBulkRanges((prev) => [...prev, { startTime: "13:00", endTime: "18:00" }])
  }

  const removeBulkRange = (idx: number) => {
    setBulkRanges((prev) => prev.filter((_, i) => i !== idx))
  }

  const handleBulkApply = () => {
    setRulesError(null)
    if (bulkTargetDays.length === 0) {
      setRulesError("一括適用する曜日を1つ以上選択してください。")
      return
    }
    for (const r of bulkRanges) {
      if (!r.startTime || !r.endTime || r.endTime <= r.startTime) {
        setRulesError(
          `一括適用の時間帯 (${r.startTime} - ${r.endTime}) が不正です。開始時刻は終了時刻より前にしてください。`
        )
        return
      }
    }
    setWeekly((prev) => {
      const next = { ...prev }
      for (const dow of bulkTargetDays) {
        next[dow] = cloneRanges(bulkRanges)
      }
      return next
    })
    setBulkNotice(
      `${formatDayNames(bulkTargetDays)} に一括適用しました。右上の「変更を保存」で確定してください。`
    )
  }

  const handleBulkDisable = () => {
    setRulesError(null)
    if (bulkTargetDays.length === 0) {
      setRulesError("対象とする曜日を1つ以上選択してください。")
      return
    }
    setWeekly((prev) => {
      const next = { ...prev }
      for (const dow of bulkTargetDays) {
        next[dow] = []
      }
      return next
    })
    setBulkNotice(
      `${formatDayNames(bulkTargetDays)} を受付なしに設定しました。右上の「変更を保存」で確定してください。`
    )
  }

  const openCopyPopover = (sourceDow: number) => {
    if (copySourceDow === sourceDow) {
      setCopySourceDow(null)
      return
    }
    setCopySourceDow(sourceDow)
    setCopyTargetDays(WEEKDAYS.filter((d) => d !== sourceDow))
  }

  const toggleCopyTargetDay = (dow: number) => {
    setCopyTargetDays((prev) =>
      prev.includes(dow) ? prev.filter((d) => d !== dow) : [...prev, dow]
    )
  }

  const handleCopyApply = (sourceDow: number) => {
    setRulesError(null)
    const targets = copyTargetDays.filter((d) => d !== sourceDow)
    if (targets.length === 0) {
      setCopySourceDow(null)
      return
    }
    const sourceRanges = weekly[sourceDow] ?? []
    setWeekly((prev) => {
      const next = { ...prev }
      for (const dow of targets) {
        next[dow] = cloneRanges(sourceRanges)
      }
      return next
    })
    const sourceLabel = DAYS.find((d) => d.dow === sourceDow)?.label ?? ""
    setBulkNotice(
      `${sourceLabel}の時間帯を ${formatDayNames(targets)} にコピーしました。右上の「変更を保存」で確定してください。`
    )
    setCopySourceDow(null)
  }

  const handleSaveRules = () => {
    if (!activeSchedule) return
    setRulesError(null)
    if (!scheduleName.trim()) {
      setRulesError("スケジュール名を入力してください。")
      return
    }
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
    saveRulesMutation.mutate({
      scheduleId: activeSchedule.id,
      name: scheduleName,
      originalName: activeSchedule.name,
      rules: flat
    })
  }

  const handleCreateSchedule = (e: React.FormEvent) => {
    e.preventDefault()
    setScheduleError(null)
    if (!newScheduleName.trim()) {
      setScheduleError("スケジュール名を入力してください。")
      return
    }
    createScheduleMutation.mutate(newScheduleName.trim())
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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900">受付時間</h1>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-zinc-500">
            <Globe className="h-3.5 w-3.5" />
            基準タイムゾーン:{" "}
            <span className="font-medium text-zinc-700">{availQuery.data?.timezone}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setCreatingSchedule((v) => !v)
            setScheduleError(null)
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-800"
        >
          <Plus className="h-4 w-4" />
          スケジュールを追加
        </button>
      </div>

      {creatingSchedule && (
        <form
          onSubmit={handleCreateSchedule}
          className="flex flex-wrap items-end gap-3 rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xs"
        >
          <div className="min-w-[220px] flex-1">
            <label className="block text-xs font-medium text-zinc-700">
              新しい受付時間スケジュール名
            </label>
            <input
              type="text"
              required
              maxLength={80}
              value={newScheduleName}
              onChange={(e) => setNewScheduleName(e.target.value)}
              placeholder="例: 夜間・休日相談枠 / 平日午後のみ"
              className="mt-1.5 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-900"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCreatingSchedule(false)
                setNewScheduleName("")
              }}
              className="rounded-lg px-3.5 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100"
            >
              キャンセル
            </button>
            <button
              type="submit"
              disabled={createScheduleMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
            >
              {createScheduleMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              作成する
            </button>
          </div>
        </form>
      )}

      {scheduleError && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{scheduleError}</span>
        </div>
      )}

      {/* Schedule Selector Tabs */}
      <div className="flex flex-wrap gap-2">
        {schedules.map((sched) => {
          const isSelected = activeSchedule?.id === sched.id
          return (
            <button
              key={sched.id}
              type="button"
              onClick={() => setSelectedScheduleId(sched.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-medium transition ${
                isSelected
                  ? "border-zinc-900 bg-zinc-900 text-white shadow-2xs"
                  : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50"
              }`}
            >
              <span>{sched.name}</span>
              {sched.isDefault && (
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                    isSelected ? "bg-white/20 text-white" : "bg-zinc-100 text-zinc-500"
                  }`}
                >
                  デフォルト
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Weekly Schedule Editor for Active Schedule */}
      {activeSchedule && (
        <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xs">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-100 pb-4">
            <div className="min-w-[220px] flex-1">
              <label className="block text-[11px] font-medium text-zinc-500">スケジュール名</label>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={scheduleName}
                  maxLength={80}
                  onChange={(e) => setScheduleName(e.target.value)}
                  className="w-full max-w-xs rounded-lg border border-zinc-300 px-3 py-1.5 text-sm font-semibold text-zinc-900 outline-none focus:border-zinc-900"
                />
                {!activeSchedule.isDefault && (
                  <>
                    <button
                      type="button"
                      disabled={updateScheduleMutation.isPending}
                      onClick={() =>
                        updateScheduleMutation.mutate({ id: activeSchedule.id, isDefault: true })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50"
                    >
                      <Star className="h-3.5 w-3.5 text-amber-500" />
                      デフォルトに設定
                    </button>
                    <button
                      type="button"
                      disabled={deleteScheduleMutation.isPending}
                      onClick={() => {
                        if (window.confirm(`「${activeSchedule.name}」を削除しますか？`)) {
                          deleteScheduleMutation.mutate(activeSchedule.id)
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      削除
                    </button>
                  </>
                )}
              </div>
              <p className="mt-1.5 text-xs text-zinc-500">
                このスケジュールは「予約メニュー」ページで各メニューに割り当てられます。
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

          {/* Bulk Apply Bar */}
          <div className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-zinc-800">一括適用</h3>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setBulkTargetDays([...ALL_DAYS])}
                  className="rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 transition hover:bg-zinc-100"
                >
                  全曜日
                </button>
                <button
                  type="button"
                  onClick={() => setBulkTargetDays([...WEEKDAYS])}
                  className="rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 transition hover:bg-zinc-100"
                >
                  平日（月〜金）
                </button>
                <button
                  type="button"
                  onClick={() => setBulkTargetDays([...WEEKENDS])}
                  className="rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 transition hover:bg-zinc-100"
                >
                  土日
                </button>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {DAYS.map((day) => {
                const selected = bulkTargetDays.includes(day.dow)
                return (
                  <button
                    key={day.dow}
                    type="button"
                    onClick={() => toggleBulkTargetDay(day.dow)}
                    className={`flex h-8 w-8 items-center justify-center rounded-lg border text-xs font-medium transition ${
                      selected
                        ? "border-zinc-900 bg-zinc-900 text-white"
                        : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100"
                    }`}
                  >
                    {day.short}
                  </button>
                )
              })}
            </div>

            <div className="mt-3 space-y-2">
              {bulkRanges.map((range, idx) => (
                <div key={idx} className="flex flex-wrap items-center gap-2">
                  <input
                    type="time"
                    value={range.startTime}
                    onChange={(e) => updateBulkRange(idx, "startTime", e.target.value)}
                    className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-zinc-900"
                  />
                  <span className="text-zinc-400">–</span>
                  <input
                    type="time"
                    value={range.endTime}
                    onChange={(e) => updateBulkRange(idx, "endTime", e.target.value)}
                    className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-zinc-900"
                  />
                  {idx === 0 ? (
                    <button
                      type="button"
                      onClick={addBulkRange}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      時間帯追加
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => removeBulkRange(idx)}
                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-50 hover:text-rose-600"
                      title="この時間帯を削除"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={bulkTargetDays.length === 0}
                onClick={handleBulkApply}
                className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Check className="h-3.5 w-3.5" />
                選択した曜日に適用
              </button>
              <button
                type="button"
                disabled={bulkTargetDays.length === 0}
                onClick={handleBulkDisable}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-600 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                受付なしにする
              </button>
            </div>
          </div>

          {bulkNotice && (
            <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
              <span>{bulkNotice}</span>
              <button
                type="button"
                onClick={() => setBulkNotice(null)}
                className="rounded p-0.5 text-amber-600 hover:bg-amber-100"
                aria-label="閉じる"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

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
              const isCopyOpen = copySourceDow === day.dow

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
                            <>
                              <button
                                type="button"
                                onClick={() => addRange(day.dow)}
                                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50"
                                title="時間帯を追加"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                追加
                              </button>
                              <button
                                type="button"
                                onClick={() => openCopyPopover(day.dow)}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                                  isCopyOpen
                                    ? "border-zinc-900 bg-zinc-900 text-white"
                                    : "border-zinc-200 text-zinc-600 hover:bg-zinc-50"
                                }`}
                                title="他の曜日にコピー"
                              >
                                <Copy className="h-3.5 w-3.5" />
                                他の曜日へコピー
                              </button>
                            </>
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

                      {isCopyOpen && (
                        <div className="mt-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-zinc-800">
                              {day.label}の時間帯をコピーする曜日
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setCopyTargetDays(ALL_DAYS.filter((d) => d !== day.dow))
                                }
                                className="rounded border border-zinc-200 bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100"
                              >
                                全曜日
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setCopyTargetDays(WEEKDAYS.filter((d) => d !== day.dow))
                                }
                                className="rounded border border-zinc-200 bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100"
                              >
                                平日
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setCopyTargetDays(WEEKENDS.filter((d) => d !== day.dow))
                                }
                                className="rounded border border-zinc-200 bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100"
                              >
                                土日
                              </button>
                            </div>
                          </div>

                          <div className="mt-2.5 flex flex-wrap gap-2">
                            {DAYS.map((target) => {
                              const isSelf = target.dow === day.dow
                              const checked = isSelf || copyTargetDays.includes(target.dow)
                              return (
                                <label
                                  key={target.dow}
                                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs ${
                                    isSelf
                                      ? "cursor-not-allowed border-zinc-200 bg-zinc-100 text-zinc-400"
                                      : checked
                                        ? "cursor-pointer border-zinc-900 bg-zinc-900 text-white"
                                        : "cursor-pointer border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100"
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    disabled={isSelf}
                                    checked={checked}
                                    onChange={() => toggleCopyTargetDay(target.dow)}
                                    className="sr-only"
                                  />
                                  <span>{target.short}</span>
                                </label>
                              )
                            })}
                          </div>

                          <div className="mt-3 flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setCopySourceDow(null)}
                              className="rounded-lg px-2.5 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-200/70"
                            >
                              キャンセル
                            </button>
                            <button
                              type="button"
                              disabled={copyTargetDays.filter((d) => d !== day.dow).length === 0}
                              onClick={() => handleCopyApply(day.dow)}
                              className="rounded-lg bg-zinc-900 px-3 py-1 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-40"
                            >
                              適用する
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* Date Overrides */}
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
