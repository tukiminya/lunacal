import { Check, Plus, Trash2 } from "lucide-react"
import { ALL_DAYS, DAYS, type TimeRange, WEEKDAYS, WEEKENDS } from "./types.ts"

export function BulkApplyPanel({
  bulkRanges,
  bulkTargetDays,
  onSetTargetDays,
  onToggleTargetDay,
  onUpdateRange,
  onAddRange,
  onRemoveRange,
  onApply,
  onDisable
}: {
  readonly bulkRanges: ReadonlyArray<TimeRange>
  readonly bulkTargetDays: ReadonlyArray<number>
  readonly onSetTargetDays: (days: Array<number>) => void
  readonly onToggleTargetDay: (dow: number) => void
  readonly onUpdateRange: (idx: number, field: "startTime" | "endTime", value: string) => void
  readonly onAddRange: () => void
  readonly onRemoveRange: (idx: number) => void
  readonly onApply: () => void
  readonly onDisable: () => void
}) {
  return (
    <div className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-zinc-800">一括適用</h3>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onSetTargetDays([...ALL_DAYS])}
            className="rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 transition hover:bg-zinc-100"
          >
            全曜日
          </button>
          <button
            type="button"
            onClick={() => onSetTargetDays([...WEEKDAYS])}
            className="rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 transition hover:bg-zinc-100"
          >
            平日（月〜金）
          </button>
          <button
            type="button"
            onClick={() => onSetTargetDays([...WEEKENDS])}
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
              onClick={() => onToggleTargetDay(day.dow)}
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
              onChange={(e) => onUpdateRange(idx, "startTime", e.target.value)}
              className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-zinc-900"
            />
            <span className="text-zinc-400">–</span>
            <input
              type="time"
              value={range.endTime}
              onChange={(e) => onUpdateRange(idx, "endTime", e.target.value)}
              className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-zinc-900"
            />
            {idx === 0 ? (
              <button
                type="button"
                onClick={onAddRange}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100"
              >
                <Plus className="h-3.5 w-3.5" />
                時間帯追加
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onRemoveRange(idx)}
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
          onClick={onApply}
          className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Check className="h-3.5 w-3.5" />
          選択した曜日に適用
        </button>
        <button
          type="button"
          disabled={bulkTargetDays.length === 0}
          onClick={onDisable}
          className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-600 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
        >
          受付なしにする
        </button>
      </div>
    </div>
  )
}
