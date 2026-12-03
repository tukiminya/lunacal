import { Link } from "@tanstack/react-router"
import {
  ArrowDown,
  ArrowUp,
  Check,
  Clock,
  Copy,
  ExternalLink,
  GripVertical,
  Pencil,
  Trash2
} from "lucide-react"
import { formatDurationBadge } from "../../../../shared/duration.ts"
import type { EventType } from "../../../../shared/schemas.ts"
import { LocationDisplay } from "../../LocationDisplay.tsx"

export function EventTypeCard({
  eventType,
  scheduleName,
  copied,
  canMoveUp,
  canMoveDown,
  isDragging,
  isDragOver,
  isReordering,
  onMoveUp,
  onMoveDown,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onToggleActive,
  onCopyLink,
  onEdit,
  onDelete
}: {
  readonly eventType: EventType
  readonly scheduleName: string
  readonly copied: boolean
  readonly canMoveUp: boolean
  readonly canMoveDown: boolean
  readonly isDragging: boolean
  readonly isDragOver: boolean
  readonly isReordering: boolean
  readonly onMoveUp: () => void
  readonly onMoveDown: () => void
  readonly onDragStart: () => void
  readonly onDragOver: (e: React.DragEvent<HTMLDivElement>) => void
  readonly onDrop: () => void
  readonly onDragEnd: () => void
  readonly onToggleActive: (isActive: boolean) => void
  readonly onCopyLink: () => void
  readonly onEdit: () => void
  readonly onDelete: () => void
}) {
  return (
    <div
      draggable={!isReordering}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      className={`relative overflow-hidden rounded-2xl border bg-white p-5 shadow-2xs transition ${
        isDragOver
          ? "border-zinc-900 ring-2 ring-zinc-900/15"
          : "border-zinc-200"
      } ${isDragging ? "opacity-50" : ""}`}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex shrink-0 flex-col items-center gap-0.5 pt-0.5">
            <span
              className="cursor-grab text-zinc-300 transition hover:text-zinc-500 active:cursor-grabbing"
              title="ドラッグして並び替え"
              aria-hidden="true"
            >
              <GripVertical className="h-4 w-4" />
            </span>
            <button
              type="button"
              onClick={onMoveUp}
              disabled={!canMoveUp || isReordering}
              title="上へ移動"
              aria-label={`${eventType.title} を上へ移動`}
              className="rounded p-0.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 disabled:cursor-not-allowed disabled:opacity-25"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onMoveDown}
              disabled={!canMoveDown || isReordering}
              title="下へ移動"
              aria-label={`${eventType.title} を下へ移動`}
              className="rounded p-0.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 disabled:cursor-not-allowed disabled:opacity-25"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-zinc-900">{eventType.title}</h2>
              <span className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-700">
                <Clock className="h-3 w-3 text-zinc-500" />
                {formatDurationBadge(eventType.durationMinutes, eventType.durationOptions)}
              </span>
              {eventType.durationOptions.length >= 2 && (
                <span className="rounded-md bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700">
                  Dynamic
                </span>
              )}
              <span
                className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                  eventType.allowWeekends
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-amber-50 text-amber-700"
                }`}
              >
                {eventType.allowWeekends ? "土日可" : "平日限定"}
              </span>
              {eventType.requiresApproval && (
                <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                  承認制
                </span>
              )}
              {!eventType.isActive && (
                <span className="rounded-md bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-500">
                  非公開
                </span>
              )}
            </div>
            <p className="mt-1 font-mono text-xs text-zinc-500">/book/{eventType.slug}</p>
            {eventType.description && (
              <p className="mt-1.5 line-clamp-2 text-sm text-zinc-600">{eventType.description}</p>
            )}
            {(eventType.locationType === "google_meet" || eventType.location) && (
              <div className="mt-2 flex items-center text-xs text-zinc-600">
                <LocationDisplay
                  locationType={eventType.locationType}
                  location={eventType.location}
                />
              </div>
            )}
            <p className="mt-2 text-xs text-zinc-400">
              受付時間: {scheduleName} / 間隔: {eventType.slotIntervalMinutes}分 / バッファ: 前
              {eventType.bufferBeforeMinutes}分・後{eventType.bufferAfterMinutes}分 / 最短受付:{" "}
              {eventType.minNoticeMinutes}分前 / 最大{eventType.maxDaysAhead}日先
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50">
            <input
              type="checkbox"
              checked={eventType.isActive}
              onChange={(e) => onToggleActive(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-zinc-900"
            />
            公開
          </label>
          <button
            type="button"
            onClick={onCopyLink}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copied ? "コピー済" : "URLコピー"}
          </button>
          {eventType.isActive && (
            <Link
              to="/book/$slug"
              params={{ slug: eventType.slug }}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
              title="予約ページを開く"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          )}
          <button
            type="button"
            onClick={onEdit}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
          >
            <Pencil className="h-3.5 w-3.5" />
            編集
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="inline-flex items-center rounded-lg border border-zinc-200 p-1.5 text-zinc-400 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
            title="削除"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  )
}
