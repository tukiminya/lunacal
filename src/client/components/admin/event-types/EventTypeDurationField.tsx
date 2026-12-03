import { X } from "lucide-react"
import {
  MAX_DURATION_MINUTES,
  MAX_DURATION_OPTIONS,
  MIN_DURATION_MINUTES
} from "../../../../shared/duration.ts"
import { DURATION_PRESETS } from "./types.ts"

export function EventTypeDurationField({
  useDynamicDuration,
  durationMinutes,
  durationOptions,
  customDurationInput,
  onToggleDynamicMode,
  onChangeDurationMinutes,
  onToggleDurationOption,
  onChangeCustomInput,
  onAddCustomDuration
}: {
  readonly useDynamicDuration: boolean
  readonly durationMinutes: number
  readonly durationOptions: ReadonlyArray<number>
  readonly customDurationInput: string
  readonly onToggleDynamicMode: (enabled: boolean) => void
  readonly onChangeDurationMinutes: (minutes: number) => void
  readonly onToggleDurationOption: (minutes: number) => void
  readonly onChangeCustomInput: (value: string) => void
  readonly onAddCustomDuration: () => void
}) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <span className="block text-xs font-medium text-zinc-700">所要時間</span>
        <div className="inline-flex rounded-lg border border-zinc-200 p-0.5 text-[11px] font-medium">
          <button
            type="button"
            onClick={() => onToggleDynamicMode(false)}
            className={`rounded-md px-2.5 py-1 transition ${
              !useDynamicDuration ? "bg-zinc-900 text-white" : "text-zinc-500 hover:text-zinc-900"
            }`}
          >
            固定
          </button>
          <button
            type="button"
            onClick={() => onToggleDynamicMode(true)}
            className={`rounded-md px-2.5 py-1 transition ${
              useDynamicDuration ? "bg-zinc-900 text-white" : "text-zinc-500 hover:text-zinc-900"
            }`}
          >
            Dynamic（選択式）
          </button>
        </div>
      </div>

      {useDynamicDuration ? (
        <div className="mt-2 space-y-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5">
          <p className="text-[11px] text-zinc-500">
            予約者が選択できる所要時間を2つ以上選んでください（最大{MAX_DURATION_OPTIONS}個）。
          </p>
          <div className="flex flex-wrap gap-1.5">
            {DURATION_PRESETS.map((min) => {
              const selected = durationOptions.includes(min)
              return (
                <button
                  key={min}
                  type="button"
                  onClick={() => onToggleDurationOption(min)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                    selected
                      ? "border-zinc-900 bg-zinc-900 text-white"
                      : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100"
                  }`}
                >
                  {min}分
                </button>
              )
            })}
            {durationOptions
              .filter((m) => !(DURATION_PRESETS as ReadonlyArray<number>).includes(m))
              .map((min) => (
                <button
                  key={min}
                  type="button"
                  onClick={() => onToggleDurationOption(min)}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-900 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-white"
                >
                  {min}分
                  <X className="h-3 w-3" />
                </button>
              ))}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={MIN_DURATION_MINUTES}
                max={MAX_DURATION_MINUTES}
                value={customDurationInput}
                onChange={(e) => onChangeCustomInput(e.target.value)}
                placeholder="カスタム (分)"
                className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-zinc-900"
              />
              <button
                type="button"
                onClick={onAddCustomDuration}
                className="shrink-0 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
              >
                追加
              </button>
            </div>

            <div className="flex items-center gap-2">
              <label className="shrink-0 text-xs text-zinc-600">デフォルト:</label>
              <select
                value={durationMinutes}
                onChange={(e) => onChangeDurationMinutes(Number(e.target.value))}
                disabled={durationOptions.length === 0}
                className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-zinc-900"
              >
                {durationOptions.map((m) => (
                  <option key={m} value={m}>
                    {m}分
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-1.5">
          <input
            type="number"
            min={MIN_DURATION_MINUTES}
            max={MAX_DURATION_MINUTES}
            required
            value={durationMinutes}
            onChange={(e) => onChangeDurationMinutes(Number(e.target.value))}
            className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-900"
          />
        </div>
      )}
    </div>
  )
}
