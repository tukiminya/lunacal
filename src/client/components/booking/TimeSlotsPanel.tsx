import type { TimeSlot } from "../../../shared/schemas.ts"
import { formatTime, formatYmdLabel } from "../../lib/date.ts"
import { RecommendedCornerMark } from "./RecommendedCornerMark.tsx"

interface TimeSlotsPanelProps {
  readonly selectedDate: string | null
  readonly timezone: string
  readonly use24h: boolean
  readonly onChangeUse24h: (use24h: boolean) => void
  readonly formError: string | null
  readonly isLoading: boolean
  readonly slots: ReadonlyArray<TimeSlot>
  readonly recommendedStartSet: ReadonlySet<string>
  readonly onSelectSlot: (slot: TimeSlot) => void
}

export function TimeSlotsPanel({
  selectedDate,
  timezone,
  use24h,
  onChangeUse24h,
  formError,
  isLoading,
  slots,
  recommendedStartSet,
  onSelectSlot
}: TimeSlotsPanelProps) {
  return (
    <section className="flex flex-col p-6">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-zinc-900">
          {selectedDate ? formatYmdLabel(selectedDate) : "日付を選択"}
        </h3>
        <div className="inline-flex rounded-lg border border-zinc-200 p-0.5 text-[11px] font-medium">
          <button
            type="button"
            onClick={() => onChangeUse24h(false)}
            className={`rounded-md px-2 py-0.5 transition ${
              !use24h ? "bg-zinc-900 text-white" : "text-zinc-500 hover:text-zinc-900"
            }`}
          >
            12h
          </button>
          <button
            type="button"
            onClick={() => onChangeUse24h(true)}
            className={`rounded-md px-2 py-0.5 transition ${
              use24h ? "bg-zinc-900 text-white" : "text-zinc-500 hover:text-zinc-900"
            }`}
          >
            24h
          </button>
        </div>
      </div>

      {formError && (
        <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
          {formError}
        </div>
      )}

      {!selectedDate ? (
        <div className="flex flex-1 items-center justify-center py-10 text-center text-xs text-zinc-400">
          カレンダーから予約可能な日付をお選びください
        </div>
      ) : isLoading ? (
        <div className="space-y-2">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-10 animate-pulse rounded-lg bg-zinc-100" />
          ))}
        </div>
      ) : slots.length === 0 ? (
        <div className="flex flex-1 items-center justify-center py-10 text-center text-xs text-zinc-500">
          この日は空き枠がありません
        </div>
      ) : (
        <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
          {slots.map((slot) => {
            const isRecommended = recommendedStartSet.has(slot.startAt)
            return (
              <button
                key={slot.startAt}
                type="button"
                onClick={() => onSelectSlot(slot)}
                className="relative flex w-full items-center justify-center overflow-hidden rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm font-medium text-zinc-900 transition hover:border-zinc-900 hover:bg-zinc-900 hover:text-white"
              >
                <span>{formatTime(slot.startAt, timezone, use24h)}</span>
                {isRecommended && (
                  <RecommendedCornerMark className="pointer-events-none absolute top-0 right-0 size-4" />
                )}
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}
