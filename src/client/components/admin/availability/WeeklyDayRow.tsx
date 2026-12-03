import { Copy, Plus, Trash2 } from "lucide-react"
import { ALL_DAYS, DAYS, type TimeRange, WEEKDAYS, WEEKENDS } from "./types.ts"

export function WeeklyDayRow({
  day,
  ranges,
  isCopyOpen,
  copyTargetDays,
  onToggleDay,
  onUpdateRange,
  onAddRange,
  onRemoveRange,
  onOpenCopy,
  onCloseCopy,
  onSetCopyTargetDays,
  onToggleCopyTargetDay,
  onApplyCopy
}: {
  readonly day: { readonly dow: number; readonly label: string; readonly short: string }
  readonly ranges: ReadonlyArray<TimeRange>
  readonly isCopyOpen: boolean
  readonly copyTargetDays: ReadonlyArray<number>
  readonly onToggleDay: (enabled: boolean) => void
  readonly onUpdateRange: (idx: number, field: "startTime" | "endTime", value: string) => void
  readonly onAddRange: () => void
  readonly onRemoveRange: (idx: number) => void
  readonly onOpenCopy: () => void
  readonly onCloseCopy: () => void
  readonly onSetCopyTargetDays: (days: Array<number>) => void
  readonly onToggleCopyTargetDay: (dow: number) => void
  readonly onApplyCopy: () => void
}) {
  const enabled = ranges.length > 0

  return (
    <div className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-start">
      <label className="flex w-32 shrink-0 cursor-pointer items-center gap-2.5 pt-1.5 text-sm font-medium text-zinc-800">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => onToggleDay(e.target.checked)}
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
                onChange={(e) => onUpdateRange(idx, "startTime", e.target.value)}
                className="rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm outline-none focus:border-zinc-900"
              />
              <span className="text-zinc-400">–</span>
              <input
                type="time"
                value={range.endTime}
                onChange={(e) => onUpdateRange(idx, "endTime", e.target.value)}
                className="rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm outline-none focus:border-zinc-900"
              />
              {idx === 0 ? (
                <>
                  <button
                    type="button"
                    onClick={onAddRange}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50"
                    title="時間帯を追加"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    追加
                  </button>
                  <button
                    type="button"
                    onClick={onOpenCopy}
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
                  onClick={() => onRemoveRange(idx)}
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
                    onClick={() => onSetCopyTargetDays(ALL_DAYS.filter((d) => d !== day.dow))}
                    className="rounded border border-zinc-200 bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100"
                  >
                    全曜日
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetCopyTargetDays(WEEKDAYS.filter((d) => d !== day.dow))}
                    className="rounded border border-zinc-200 bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100"
                  >
                    平日
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetCopyTargetDays(WEEKENDS.filter((d) => d !== day.dow))}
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
                        onChange={() => onToggleCopyTargetDay(target.dow)}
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
                  onClick={onCloseCopy}
                  className="rounded-lg px-2.5 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-200/70"
                >
                  キャンセル
                </button>
                <button
                  type="button"
                  disabled={copyTargetDays.filter((d) => d !== day.dow).length === 0}
                  onClick={onApplyCopy}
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
}
