import { Sparkles } from "lucide-react"
import type { TimeSlot } from "../../../shared/schemas.ts"
import { formatTime, formatYmdLabel } from "../../lib/date.ts"

export interface RecommendedSlotItem {
  readonly slot: TimeSlot
  readonly reason: string
}

interface TimeSlotsPanelProps {
  readonly selectedDate: string | null
  readonly timezone: string
  readonly use24h: boolean
  readonly onChangeUse24h: (use24h: boolean) => void
  readonly formError: string | null
  readonly isLoading: boolean
  readonly slots: ReadonlyArray<TimeSlot>
  readonly recommendedSlotItems: ReadonlyArray<RecommendedSlotItem>
  readonly recommendedByStartAt: ReadonlyMap<string, string>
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
  recommendedSlotItems,
  recommendedByStartAt,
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
          {recommendedSlotItems.length > 0 && (
            <div className="mb-3 rounded-xl border border-amber-200/80 bg-amber-50/60 p-2.5">
              <div className="mb-2 flex items-center gap-1 text-[11px] font-semibold text-amber-800">
                <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                <span>おすすめの時間帯</span>
              </div>
              <div className="space-y-1.5">
                {recommendedSlotItems.map(({ slot, reason }) => (
                  <button
                    key={`rec-${slot.startAt}`}
                    type="button"
                    onClick={() => onSelectSlot(slot)}
                    className="group w-full rounded-lg border border-amber-200 bg-white px-2.5 py-2 text-left transition hover:border-zinc-900 hover:bg-zinc-900 hover:text-white"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">
                        {formatTime(slot.startAt, timezone, use24h)}
                      </span>
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 group-hover:bg-white/20 group-hover:text-white">
                        おすすめ
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-zinc-500 group-hover:text-zinc-300">
                      {reason}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {slots.map((slot) => {
            const recReason = recommendedByStartAt.get(slot.startAt)
            return (
              <button
                key={slot.startAt}
                type="button"
                title={recReason}
                onClick={() => onSelectSlot(slot)}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm font-medium text-zinc-900 transition hover:border-zinc-900 hover:bg-zinc-900 hover:text-white"
              >
                <span>{formatTime(slot.startAt, timezone, use24h)}</span>
                {recReason && <Sparkles className="h-3.5 w-3.5 text-amber-500" />}
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}
