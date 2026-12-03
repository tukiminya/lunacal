import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { AlertCircle, Check, Globe, Loader2, Plus, Save, Star, Trash2, X } from "lucide-react"
import { useEffect, useState } from "react"
import type { AvailabilityRuleInput } from "../../../shared/schemas.ts"
import { BulkApplyPanel } from "../../components/admin/availability/BulkApplyPanel.tsx"
import { DateOverridesSection } from "../../components/admin/availability/DateOverridesSection.tsx"
import {
  buildWeeklyMap,
  cloneRanges,
  DAYS,
  formatDayNames,
  type TimeRange,
  WEEKDAYS,
  type WeeklyMap
} from "../../components/admin/availability/types.ts"
import { WeeklyDayRow } from "../../components/admin/availability/WeeklyDayRow.tsx"
import { ApiClientError, runApi } from "../../lib/api.ts"

export const Route = createFileRoute("/admin/availability")({
  component: AdminAvailabilityPage
})

function AdminAvailabilityPage() {
  const queryClient = useQueryClient()

  const [selectedScheduleId, setSelectedScheduleId] = useState<string | null>(null)
  const [scheduleName, setScheduleName] = useState("")
  const [weekly, setWeekly] = useState<WeeklyMap>(() => buildWeeklyMap([]))
  const [rulesSaved, setRulesSaved] = useState(false)
  const [rulesError, setRulesError] = useState<string | null>(null)
  const [bulkNotice, setBulkNotice] = useState<string | null>(null)

  const [creatingSchedule, setCreatingSchedule] = useState(false)
  const [newScheduleName, setNewScheduleName] = useState("")
  const [scheduleError, setScheduleError] = useState<string | null>(null)

  const [bulkRanges, setBulkRanges] = useState<Array<TimeRange>>([
    { startTime: "09:00", endTime: "18:00" }
  ])
  const [bulkTargetDays, setBulkTargetDays] = useState<Array<number>>([...WEEKDAYS])
  const [copySourceDow, setCopySourceDow] = useState<number | null>(null)
  const [copyTargetDays, setCopyTargetDays] = useState<Array<number>>([])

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
      runApi((client) => client.admin.createAvailabilitySchedule({ payload: { name } })),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["admin", "availability"] })
      setSelectedScheduleId(created.id)
      setNewScheduleName("")
      setCreatingSchedule(false)
      setScheduleError(null)
    },
    onError: (err) => {
      setScheduleError(
        err instanceof ApiClientError ? err.message : "スケジュールの作成に失敗しました。"
      )
    }
  })

  const updateScheduleMutation = useMutation({
    mutationFn: ({ id, name, isDefault }: { id: string; name?: string; isDefault?: boolean }) =>
      runApi((client) =>
        client.admin.updateAvailabilitySchedule({ params: { id }, payload: { name, isDefault } })
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "availability"] })
      setScheduleError(null)
    },
    onError: (err) => {
      setScheduleError(
        err instanceof ApiClientError ? err.message : "スケジュールの更新に失敗しました。"
      )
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
      setScheduleError(
        err instanceof ApiClientError ? err.message : "スケジュールの削除に失敗しました。"
      )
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
        client.admin.replaceScheduleRules({ params: { id: scheduleId }, payload: { rules } })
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
      for (const dow of bulkTargetDays) next[dow] = cloneRanges(bulkRanges)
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
      for (const dow of bulkTargetDays) next[dow] = []
      return next
    })
    setBulkNotice(
      `${formatDayNames(bulkTargetDays)} を受付なしに設定しました。右上の「変更を保存」で確定してください。`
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
      for (const dow of targets) next[dow] = cloneRanges(sourceRanges)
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
        flat.push({ dayOfWeek: day.dow, startTime: range.startTime, endTime: range.endTime })
      }
    }
    saveRulesMutation.mutate({
      scheduleId: activeSchedule.id,
      name: scheduleName,
      originalName: activeSchedule.name,
      rules: flat
    })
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
          onSubmit={(e) => {
            e.preventDefault()
            setScheduleError(null)
            if (!newScheduleName.trim()) {
              setScheduleError("スケジュール名を入力してください。")
              return
            }
            createScheduleMutation.mutate(newScheduleName.trim())
          }}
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

          <BulkApplyPanel
            bulkRanges={bulkRanges}
            bulkTargetDays={bulkTargetDays}
            onSetTargetDays={setBulkTargetDays}
            onToggleTargetDay={(dow) =>
              setBulkTargetDays((prev) =>
                prev.includes(dow) ? prev.filter((d) => d !== dow) : [...prev, dow]
              )
            }
            onUpdateRange={(idx, field, value) =>
              setBulkRanges((prev) => {
                const next = [...prev]
                next[idx] = { ...next[idx]!, [field]: value }
                return next
              })
            }
            onAddRange={() =>
              setBulkRanges((prev) => [...prev, { startTime: "13:00", endTime: "18:00" }])
            }
            onRemoveRange={(idx) => setBulkRanges((prev) => prev.filter((_, i) => i !== idx))}
            onApply={handleBulkApply}
            onDisable={handleBulkDisable}
          />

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
            {DAYS.map((day) => (
              <WeeklyDayRow
                key={day.dow}
                day={day}
                ranges={weekly[day.dow] ?? []}
                isCopyOpen={copySourceDow === day.dow}
                copyTargetDays={copyTargetDays}
                onToggleDay={(enabled) =>
                  setWeekly((prev) => ({
                    ...prev,
                    [day.dow]: enabled ? [{ startTime: "09:00", endTime: "18:00" }] : []
                  }))
                }
                onUpdateRange={(idx, field, value) =>
                  setWeekly((prev) => {
                    const next = [...(prev[day.dow] ?? [])]
                    next[idx] = { ...next[idx]!, [field]: value }
                    return { ...prev, [day.dow]: next }
                  })
                }
                onAddRange={() =>
                  setWeekly((prev) => ({
                    ...prev,
                    [day.dow]: [...(prev[day.dow] ?? []), { startTime: "13:00", endTime: "18:00" }]
                  }))
                }
                onRemoveRange={(idx) =>
                  setWeekly((prev) => ({
                    ...prev,
                    [day.dow]: (prev[day.dow] ?? []).filter((_, i) => i !== idx)
                  }))
                }
                onOpenCopy={() => {
                  if (copySourceDow === day.dow) {
                    setCopySourceDow(null)
                  } else {
                    setCopySourceDow(day.dow)
                    setCopyTargetDays(WEEKDAYS.filter((d) => d !== day.dow))
                  }
                }}
                onCloseCopy={() => setCopySourceDow(null)}
                onSetCopyTargetDays={setCopyTargetDays}
                onToggleCopyTargetDay={(dow) =>
                  setCopyTargetDays((prev) =>
                    prev.includes(dow) ? prev.filter((d) => d !== dow) : [...prev, dow]
                  )
                }
                onApplyCopy={() => handleCopyApply(day.dow)}
              />
            ))}
          </div>
        </section>
      )}

      <DateOverridesSection overrides={availQuery.data?.overrides ?? []} />
    </div>
  )
}
