import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react"
import { useMemo } from "react"
import { formatMonthHeading, formatYmd } from "../../lib/date.ts"
import { RecommendedCornerMark } from "./RecommendedCornerMark.tsx"

const WEEKDAY_HEADERS = ["日", "月", "火", "水", "木", "金", "土"]

function buildMonthGrid(year: number, month: number): Array<string | null> {
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay()
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const cells: Array<string | null> = []
  for (let i = 0; i < firstDow; i++) {
    cells.push(null)
  }
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(formatYmd(year, month, day))
  }
  while (cells.length % 7 !== 0) {
    cells.push(null)
  }
  return cells
}

interface MonthCalendarGridProps {
  readonly viewYear: number
  readonly viewMonth: number
  readonly canGoPrevMonth: boolean
  readonly onPrevMonth: () => void
  readonly onNextMonth: () => void
  readonly availableDateSet: ReadonlySet<string>
  readonly recommendedDates?: ReadonlyArray<string>
  readonly selectedDate: string | null
  readonly todayYmd: string
  readonly onSelectDate: (ymd: string) => void
  readonly isLoading: boolean
  readonly emptyMessage: string
  readonly compact?: boolean
}

export function MonthCalendarGrid({
  viewYear,
  viewMonth,
  canGoPrevMonth,
  onPrevMonth,
  onNextMonth,
  availableDateSet,
  recommendedDates = [],
  selectedDate,
  todayYmd,
  onSelectDate,
  isLoading,
  emptyMessage,
  compact = false
}: MonthCalendarGridProps) {
  const monthGrid = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth])
  const recommendedDateSet = useMemo(() => new Set(recommendedDates), [recommendedDates])

  return (
    <div>
      <div className={`${compact ? "mb-3" : "mb-5"} flex items-center justify-between`}>
        <h3 className={`${compact ? "text-sm" : "text-base"} font-semibold text-zinc-900`}>
          {formatMonthHeading(viewYear, viewMonth)}
        </h3>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onPrevMonth}
            disabled={!canGoPrevMonth}
            aria-label="前の月"
            className={`flex ${compact ? "h-7 w-7" : "h-8 w-8"} items-center justify-center rounded-lg border border-zinc-200 text-zinc-700 transition hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-35`}
          >
            <ChevronLeft className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} />
          </button>
          <button
            type="button"
            onClick={onNextMonth}
            aria-label="次の月"
            className={`flex ${compact ? "h-7 w-7" : "h-8 w-8"} items-center justify-center rounded-lg border border-zinc-200 text-zinc-700 transition hover:bg-zinc-50`}
          >
            <ChevronRight className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} />
          </button>
        </div>
      </div>

      <div
        className={`grid grid-cols-7 gap-1 text-center ${compact ? "text-[11px]" : "text-xs"} font-medium text-zinc-400`}
      >
        {WEEKDAY_HEADERS.map((label) => (
          <div key={label} className={compact ? "py-1" : "py-2"}>
            {label}
          </div>
        ))}
      </div>

      <div className={`mt-1 grid grid-cols-7 ${compact ? "gap-1" : "gap-1.5"}`}>
        {monthGrid.map((ymd, idx) => {
          if (!ymd) {
            return <div key={`empty-${idx}`} className="aspect-square" />
          }
          const dayNum = Number(ymd.slice(8, 10))
          const isAvailable = availableDateSet.has(ymd)
          const isSelected = selectedDate === ymd
          const isToday = ymd === todayYmd
          const isRecommended = isAvailable && recommendedDateSet.has(ymd)

          return (
            <button
              key={ymd}
              type="button"
              disabled={!isAvailable}
              onClick={() => onSelectDate(ymd)}
              className={`relative flex aspect-square items-center justify-center overflow-hidden font-medium transition ${
                compact ? "rounded-lg text-xs" : "rounded-xl text-sm"
              } ${
                isSelected
                  ? compact
                    ? "bg-zinc-900 text-white"
                    : "bg-zinc-900 text-white shadow-xs"
                  : isAvailable
                    ? compact
                      ? "bg-zinc-100 text-zinc-900 hover:bg-zinc-200"
                      : "bg-zinc-100/90 text-zinc-900 hover:bg-zinc-200/80"
                    : "cursor-not-allowed text-zinc-300"
              }`}
            >
              <span>{dayNum}</span>
              {isRecommended && (
                <RecommendedCornerMark
                  className={`pointer-events-none absolute top-0 right-0 ${
                    compact ? "size-4" : "size-5"
                  }`}
                />
              )}
              {isToday && (
                <span
                  className={`absolute ${compact ? "bottom-1" : "bottom-1.5"} h-1 w-1 rounded-full ${
                    isSelected ? "bg-white" : "bg-zinc-900"
                  }`}
                />
              )}
            </button>
          )
        })}
      </div>

      {!isLoading && recommendedDates.length > 0 && (
        <p
          className={`${compact ? "mt-2.5" : "mt-3"} flex items-center justify-center gap-1 text-[11px] text-zinc-500`}
        >
          <RecommendedCornerMark className="size-2.5 shrink-0" />
          <span>：おすすめの日程</span>
        </p>
      )}

      {isLoading && (
        <div
          className={`${compact ? "mt-3 gap-1.5" : "mt-4 gap-2"} flex items-center justify-center text-xs text-zinc-400`}
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          空き日程を確認中...
        </div>
      )}
      {!isLoading && availableDateSet.size === 0 && (
        <p className={`${compact ? "mt-3" : "mt-4"} text-center text-xs text-zinc-500`}>
          {emptyMessage}
        </p>
      )}
    </div>
  )
}
