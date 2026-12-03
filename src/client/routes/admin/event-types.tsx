import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import {
  AlertCircle,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  X
} from "lucide-react"
import { useState } from "react"
import {
  formatDurationBadge,
  MAX_DURATION_MINUTES,
  MAX_DURATION_OPTIONS,
  MIN_DURATION_MINUTES
} from "../../../shared/duration.ts"
import { detectUrlServiceBrand } from "../../../shared/location.ts"
import type { EventType, LocationType } from "../../../shared/schemas.ts"
import { LocationDisplay, ServiceBrandIcon } from "../../components/LocationDisplay.tsx"
import { ApiClientError, runApi } from "../../lib/api.ts"

export const Route = createFileRoute("/admin/event-types")({
  component: AdminEventTypesPage
})

const COLOR_PRESETS = ["#18181b", "#2563eb", "#059669", "#7c3aed", "#ea580c", "#db2777"]
const DURATION_PRESETS = [15, 30, 45, 60, 90, 120] as const

interface EventTypeFormState {
  title: string
  slug: string
  description: string
  durationMinutes: number
  durationOptions: Array<number>
  slotIntervalMinutes: number
  bufferBeforeMinutes: number
  bufferAfterMinutes: number
  minNoticeMinutes: number
  maxDaysAhead: number
  locationType: LocationType
  location: string
  color: string
  allowWeekends: boolean
  requiresApproval: boolean
  availabilityScheduleId: string
  isActive: boolean
}

const DEFAULT_FORM: EventTypeFormState = {
  title: "",
  slug: "",
  description: "",
  durationMinutes: 30,
  durationOptions: [],
  slotIntervalMinutes: 15,
  bufferBeforeMinutes: 0,
  bufferAfterMinutes: 10,
  minNoticeMinutes: 60,
  maxDaysAhead: 60,
  locationType: "google_meet",
  location: "",
  color: "#18181b",
  allowWeekends: false,
  requiresApproval: false,
  availabilityScheduleId: "sched_default",
  isActive: true
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

function AdminEventTypesPage() {
  const queryClient = useQueryClient()
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<EventType | null>(null)
  const [form, setForm] = useState<EventTypeFormState>(DEFAULT_FORM)
  const [useDynamicDuration, setUseDynamicDuration] = useState(false)
  const [customDurationInput, setCustomDurationInput] = useState("")
  const [formError, setFormError] = useState<string | null>(null)
  const [pageError, setPageError] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const listQuery = useQuery({
    queryKey: ["admin", "event-types"],
    queryFn: () => runApi((client) => client.admin.listEventTypes())
  })

  const availabilityQuery = useQuery({
    queryKey: ["admin", "availability"],
    queryFn: () => runApi((client) => client.admin.getAvailability())
  })

  const schedules = availabilityQuery.data?.schedules ?? []
  const defaultScheduleId =
    schedules.find((s) => s.isDefault)?.id ?? schedules[0]?.id ?? "sched_default"
  const scheduleNameById = new Map(schedules.map((s) => [s.id, s.name]))

  const createMutation = useMutation({
    mutationFn: (payload: EventTypeFormState) =>
      runApi((client) => client.admin.createEventType({ payload })),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "event-types"] })
      queryClient.invalidateQueries({ queryKey: ["public", "profile"] })
      setModalOpen(false)
    },
    onError: (err) => {
      setFormError(err instanceof ApiClientError ? err.message : "作成に失敗しました。")
    }
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Partial<EventTypeFormState> }) =>
      runApi((client) => client.admin.updateEventType({ params: { id }, payload })),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "event-types"] })
      queryClient.invalidateQueries({ queryKey: ["public", "profile"] })
      setModalOpen(false)
      setPageError(null)
    },
    onError: (err) => {
      const msg = err instanceof ApiClientError ? err.message : "更新に失敗しました。"
      if (modalOpen) {
        setFormError(msg)
      } else {
        setPageError(msg)
      }
    }
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      runApi((client) => client.admin.deleteEventType({ params: { id } })),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "event-types"] })
      queryClient.invalidateQueries({ queryKey: ["public", "profile"] })
      setPageError(null)
    },
    onError: (err) => {
      setPageError(err instanceof ApiClientError ? err.message : "削除に失敗しました。")
    }
  })

  const openCreateModal = () => {
    setEditing(null)
    setForm({
      ...DEFAULT_FORM,
      availabilityScheduleId: defaultScheduleId
    })
    setUseDynamicDuration(false)
    setCustomDurationInput("")
    setFormError(null)
    setModalOpen(true)
  }

  const openEditModal = (et: EventType) => {
    setEditing(et)
    setForm({
      title: et.title,
      slug: et.slug,
      description: et.description,
      durationMinutes: et.durationMinutes,
      durationOptions: [...et.durationOptions],
      slotIntervalMinutes: et.slotIntervalMinutes,
      bufferBeforeMinutes: et.bufferBeforeMinutes,
      bufferAfterMinutes: et.bufferAfterMinutes,
      minNoticeMinutes: et.minNoticeMinutes,
      maxDaysAhead: et.maxDaysAhead,
      locationType: et.locationType,
      location: et.location,
      color: et.color,
      allowWeekends: et.allowWeekends,
      requiresApproval: et.requiresApproval,
      availabilityScheduleId: et.availabilityScheduleId,
      isActive: et.isActive
    })
    setUseDynamicDuration(et.durationOptions.length >= 2)
    setCustomDurationInput("")
    setFormError(null)
    setModalOpen(true)
  }

  const handleToggleDynamicMode = (enabled: boolean) => {
    setUseDynamicDuration(enabled)
    setFormError(null)
    if (!enabled) {
      setForm((prev) => ({ ...prev, durationOptions: [] }))
      return
    }
    setForm((prev) => {
      if (prev.durationOptions.length >= 2) {
        return prev
      }
      const initial = Array.from(new Set([15, 30, 60, prev.durationMinutes]))
        .filter((n) => Number.isInteger(n) && n >= MIN_DURATION_MINUTES && n <= MAX_DURATION_MINUTES)
        .sort((a, b) => a - b)
      return {
        ...prev,
        durationOptions: initial,
        durationMinutes: initial.includes(prev.durationMinutes)
          ? prev.durationMinutes
          : (initial[0] ?? 30)
      }
    })
  }

  const handleToggleDurationOption = (minutes: number) => {
    setForm((prev) => {
      const exists = prev.durationOptions.includes(minutes)
      let next: Array<number>
      if (exists) {
        next = prev.durationOptions.filter((m) => m !== minutes)
      } else {
        if (prev.durationOptions.length >= MAX_DURATION_OPTIONS) {
          return prev
        }
        next = [...prev.durationOptions, minutes].sort((a, b) => a - b)
      }
      const nextDefault =
        next.length === 0
          ? prev.durationMinutes
          : next.includes(prev.durationMinutes)
            ? prev.durationMinutes
            : next[0]!
      return {
        ...prev,
        durationOptions: next,
        durationMinutes: nextDefault
      }
    })
  }

  const handleAddCustomDuration = () => {
    const val = Number(customDurationInput.trim())
    if (!Number.isInteger(val) || val < MIN_DURATION_MINUTES || val > MAX_DURATION_MINUTES) {
      setFormError(
        `カスタム所要時間は${MIN_DURATION_MINUTES}〜${MAX_DURATION_MINUTES}分の整数で入力してください。`
      )
      return
    }
    if (form.durationOptions.length >= MAX_DURATION_OPTIONS && !form.durationOptions.includes(val)) {
      setFormError(`選択可能な所要時間は最大${MAX_DURATION_OPTIONS}個までです。`)
      return
    }
    setFormError(null)
    setCustomDurationInput("")
    setForm((prev) => {
      const next = Array.from(new Set([...prev.durationOptions, val])).sort((a, b) => a - b)
      return {
        ...prev,
        durationOptions: next,
        durationMinutes: next.includes(prev.durationMinutes) ? prev.durationMinutes : next[0]!
      }
    })
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    if (useDynamicDuration && form.durationOptions.length < 2) {
      setFormError("Dynamic 所要時間を有効にする場合は、2つ以上の所要時間を選択してください。")
      return
    }
    const payload: EventTypeFormState = {
      ...form,
      durationOptions: useDynamicDuration ? form.durationOptions : []
    }
    if (editing) {
      updateMutation.mutate({ id: editing.id, payload })
    } else {
      createMutation.mutate(payload)
    }
  }

  const handleCopyBookingLink = async (et: EventType) => {
    try {
      const url = `${window.location.origin}/book/${et.slug}`
      await navigator.clipboard.writeText(url)
      setCopiedId(et.id)
      setTimeout(() => setCopiedId(null), 1800)
    } catch {
      // ignore
    }
  }

  const isSaving = createMutation.isPending || updateMutation.isPending

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900">予約メニュー</h1>
          <p className="mt-1 text-sm text-zinc-500">
            予約ページに公開するミーティング枠（所要時間・バッファ・受付条件）を管理します。
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-800"
        >
          <Plus className="h-4 w-4" />
          新規作成
        </button>
      </div>

      {pageError && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{pageError}</span>
        </div>
      )}

      <div className="mt-6">
        {listQuery.isLoading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
          </div>
        ) : (listQuery.data?.length ?? 0) === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-300 bg-white px-6 py-14 text-center">
            <p className="text-sm font-medium text-zinc-700">予約メニューがまだありません</p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800"
            >
              <Plus className="h-4 w-4" />
              最初の予約メニューを作成
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {listQuery.data!.map((et) => (
              <div
                key={et.id}
                className="relative overflow-hidden rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xs"
              >
                <div
                  className="absolute inset-y-0 left-0 w-1"
                  style={{ backgroundColor: et.color }}
                />
                <div className="flex flex-col gap-4 pl-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-zinc-900">{et.title}</h2>
                      <span className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-700">
                        <Clock className="h-3 w-3 text-zinc-500" />
                        {formatDurationBadge(et.durationMinutes, et.durationOptions)}
                      </span>
                      {et.durationOptions.length >= 2 && (
                        <span className="rounded-md bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700">
                          Dynamic
                        </span>
                      )}
                      <span
                        className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                          et.allowWeekends
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {et.allowWeekends ? "土日可" : "平日限定"}
                      </span>
                      {et.requiresApproval && (
                        <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                          承認制
                        </span>
                      )}
                      {!et.isActive && (
                        <span className="rounded-md bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-500">
                          非公開
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs font-mono text-zinc-500">/book/{et.slug}</p>
                    {et.description && (
                      <p className="mt-1.5 line-clamp-2 text-sm text-zinc-600">{et.description}</p>
                    )}
                    {(et.locationType === "google_meet" || et.location) && (
                      <div className="mt-2 flex items-center text-xs text-zinc-600">
                        <LocationDisplay locationType={et.locationType} location={et.location} />
                      </div>
                    )}
                    <p className="mt-2 text-xs text-zinc-400">
                      受付時間: {scheduleNameById.get(et.availabilityScheduleId) ?? "基本スケジュール"}{" "}
                      / 間隔: {et.slotIntervalMinutes}分 / バッファ: 前{et.bufferBeforeMinutes}分・後
                      {et.bufferAfterMinutes}分 / 最短受付: {et.minNoticeMinutes}分前 / 最大
                      {et.maxDaysAhead}日先
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50">
                      <input
                        type="checkbox"
                        checked={et.isActive}
                        onChange={(e) =>
                          updateMutation.mutate({
                            id: et.id,
                            payload: { isActive: e.target.checked }
                          })
                        }
                        className="h-3.5 w-3.5 rounded accent-zinc-900"
                      />
                      公開
                    </label>
                    <button
                      type="button"
                      onClick={() => handleCopyBookingLink(et)}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                    >
                      {copiedId === et.id ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedId === et.id ? "コピー済" : "URLコピー"}
                    </button>
                    {et.isActive && (
                      <Link
                        to="/book/$slug"
                        params={{ slug: et.slug }}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                        title="予約ページを開く"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditModal(et)}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      編集
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`「${et.title}」を削除しますか？`)) {
                          deleteMutation.mutate(et.id)
                        }
                      }}
                      className="inline-flex items-center rounded-lg border border-zinc-200 p-1.5 text-zinc-400 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                      title="削除"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-zinc-900/40 p-4 backdrop-blur-[1px]">
          <div className="my-8 w-full max-w-xl rounded-2xl border border-zinc-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-100 px-6 py-4">
              <h2 className="text-base font-bold text-zinc-900">
                {editing ? "予約メニューを編集" : "新しい予約メニュー"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 p-6">
              {formError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-zinc-700">タイトル *</label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => {
                      const title = e.target.value
                      setForm((prev) => ({
                        ...prev,
                        title,
                        slug: !editing && !prev.slug ? slugify(title) : prev.slug
                      }))
                    }}
                    placeholder="30分 オンラインミーティング"
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700">URLスラッグ *</label>
                  <input
                    type="text"
                    required
                    value={form.slug}
                    onChange={(e) => setForm((prev) => ({ ...prev, slug: e.target.value }))}
                    placeholder="30min-meeting"
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm outline-none focus:border-zinc-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700">説明</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="ミーティングの目的や内容を入力"
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-900"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-zinc-700">会議場所</span>
                <div className="mt-1.5 grid grid-cols-3 gap-2">
                  {(
                    [
                      {
                        value: "google_meet",
                        label: "Google Meet",
                        icon: (active: boolean) => (
                          <ServiceBrandIcon
                            brand="google_meet"
                            className="h-4 w-4"
                            monochrome={active}
                          />
                        )
                      },
                      {
                        value: "url",
                        label: "URL",
                        icon: (active: boolean) => (
                          <Link2 className={`h-4 w-4 ${active ? "text-white" : "text-zinc-500"}`} />
                        )
                      },
                      {
                        value: "plain_text",
                        label: "Plain Text",
                        icon: (active: boolean) => (
                          <MapPin className={`h-4 w-4 ${active ? "text-white" : "text-zinc-500"}`} />
                        )
                      }
                    ] as const
                  ).map((opt) => {
                    const active = form.locationType === opt.value
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            locationType: opt.value,
                            location:
                              opt.value === "google_meet"
                                ? ""
                                : opt.value === "url" && !/^https?:\/\//i.test(prev.location.trim())
                                  ? ""
                                  : prev.location
                          }))
                        }
                        className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition ${
                          active
                            ? "border-zinc-900 bg-zinc-900 text-white"
                            : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                        }`}
                      >
                        {opt.icon(active)}
                        <span>{opt.label}</span>
                      </button>
                    )
                  })}
                </div>

                {form.locationType === "google_meet" && (
                  <div className="mt-2 flex items-start gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-xs text-zinc-600">
                    <ServiceBrandIcon brand="google_meet" className="mt-0.5 h-4 w-4" />
                    <p>
                      Google Calendar が書き込み先として連携されている場合、予約確定時に Google Meet
                      の会議 URL が自動発行されます。
                    </p>
                  </div>
                )}

                {form.locationType === "url" && (
                  <div className="mt-2">
                    <input
                      type="url"
                      required
                      value={form.location}
                      onChange={(e) => setForm((prev) => ({ ...prev, location: e.target.value }))}
                      placeholder="https://discord.gg/... / https://app.slack.com/..."
                      className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-900"
                    />
                    {(() => {
                      const detected = detectUrlServiceBrand(form.location)
                      if (detected) {
                        const serviceLabel =
                          detected === "discord"
                            ? "Discord"
                            : detected === "slack"
                              ? "Slack"
                              : "Google Meet"
                        return (
                          <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-md bg-zinc-100 px-2 py-1 text-[11px] font-medium text-zinc-700">
                            <ServiceBrandIcon brand={detected} className="h-3.5 w-3.5" />
                            <span>{serviceLabel} としてロゴ付きで表示されます</span>
                          </div>
                        )
                      }
                      return (
                        <p className="mt-1 text-[11px] text-zinc-500">
                          Discord・Slack の URL を入力すると自動でサービスロゴが表示されます。
                        </p>
                      )
                    })()}
                  </div>
                )}

                {form.locationType === "plain_text" && (
                  <input
                    type="text"
                    value={form.location}
                    onChange={(e) => setForm((prev) => ({ ...prev, location: e.target.value }))}
                    placeholder="渋谷オフィス / オンライン（予約確定後にURLをご案内）など"
                    className="mt-2 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-900"
                  />
                )}
              </div>

              {/* Duration mode (Fixed vs Dynamic) */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="block text-xs font-medium text-zinc-700">所要時間</span>
                  <div className="inline-flex rounded-lg border border-zinc-200 p-0.5 text-[11px] font-medium">
                    <button
                      type="button"
                      onClick={() => handleToggleDynamicMode(false)}
                      className={`rounded-md px-2.5 py-1 transition ${
                        !useDynamicDuration
                          ? "bg-zinc-900 text-white"
                          : "text-zinc-500 hover:text-zinc-900"
                      }`}
                    >
                      固定
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleDynamicMode(true)}
                      className={`rounded-md px-2.5 py-1 transition ${
                        useDynamicDuration
                          ? "bg-zinc-900 text-white"
                          : "text-zinc-500 hover:text-zinc-900"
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
                        const selected = form.durationOptions.includes(min)
                        return (
                          <button
                            key={min}
                            type="button"
                            onClick={() => handleToggleDurationOption(min)}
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
                      {form.durationOptions
                        .filter((m) => !(DURATION_PRESETS as ReadonlyArray<number>).includes(m))
                        .map((min) => (
                          <button
                            key={min}
                            type="button"
                            onClick={() => handleToggleDurationOption(min)}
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
                          onChange={(e) => setCustomDurationInput(e.target.value)}
                          placeholder="カスタム (分)"
                          className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-zinc-900"
                        />
                        <button
                          type="button"
                          onClick={handleAddCustomDuration}
                          className="shrink-0 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
                        >
                          追加
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <label className="shrink-0 text-xs text-zinc-600">デフォルト:</label>
                        <select
                          value={form.durationMinutes}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              durationMinutes: Number(e.target.value)
                            }))
                          }
                          disabled={form.durationOptions.length === 0}
                          className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-zinc-900"
                        >
                          {form.durationOptions.map((m) => (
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
                      value={form.durationMinutes}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, durationMinutes: Number(e.target.value) }))
                      }
                      className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-900"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700">開始間隔 (分)</label>
                  <input
                    type="number"
                    min={5}
                    max={240}
                    required
                    value={form.slotIntervalMinutes}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, slotIntervalMinutes: Number(e.target.value) }))
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700">最大受付 (日先)</label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    required
                    value={form.maxDaysAhead}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, maxDaysAhead: Number(e.target.value) }))
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700">前バッファ (分)</label>
                  <input
                    type="number"
                    min={0}
                    max={240}
                    required
                    value={form.bufferBeforeMinutes}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, bufferBeforeMinutes: Number(e.target.value) }))
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700">後バッファ (分)</label>
                  <input
                    type="number"
                    min={0}
                    max={240}
                    required
                    value={form.bufferAfterMinutes}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, bufferAfterMinutes: Number(e.target.value) }))
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700">最短受付 (分前)</label>
                  <input
                    type="number"
                    min={0}
                    max={43200}
                    required
                    value={form.minNoticeMinutes}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, minNoticeMinutes: Number(e.target.value) }))
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700">
                  使用する受付時間スケジュール
                </label>
                <select
                  value={form.availabilityScheduleId}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, availabilityScheduleId: e.target.value }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-900"
                >
                  {schedules.length === 0 ? (
                    <option value={form.availabilityScheduleId}>基本スケジュール</option>
                  ) : (
                    schedules.map((sched) => (
                      <option key={sched.id} value={sched.id}>
                        {sched.name}
                        {sched.isDefault ? "（デフォルト）" : ""}
                      </option>
                    ))
                  )}
                </select>
                <p className="mt-1 text-[11px] text-zinc-500">
                  「受付時間」ページで作成した複数のスケジュールから選択できます。
                </p>
              </div>

              <div>
                <span className="block text-xs font-medium text-zinc-700">予約可能な曜日区分</span>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, allowWeekends: false }))}
                    className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                      !form.allowWeekends
                        ? "border-zinc-900 bg-zinc-900 text-white"
                        : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                    }`}
                  >
                    <p className="font-semibold">平日限定</p>
                    <p className={`mt-0.5 ${!form.allowWeekends ? "text-zinc-300" : "text-zinc-500"}`}>
                      月〜金のみ予約可能
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, allowWeekends: true }))}
                    className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                      form.allowWeekends
                        ? "border-zinc-900 bg-zinc-900 text-white"
                        : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                    }`}
                  >
                    <p className="font-semibold">休日も予約可</p>
                    <p className={`mt-0.5 ${form.allowWeekends ? "text-zinc-300" : "text-zinc-500"}`}>
                      土日も含めて予約可能
                    </p>
                  </button>
                </div>
                {form.allowWeekends && (
                  <p className="mt-1.5 text-[11px] text-zinc-500">
                    ※ 土日の時間帯は「受付時間」ページで設定されたルールに従います。
                  </p>
                )}
              </div>

              <div>
                <span className="block text-xs font-medium text-zinc-700">予約の確定方式</span>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, requiresApproval: false }))}
                    className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                      !form.requiresApproval
                        ? "border-zinc-900 bg-zinc-900 text-white"
                        : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                    }`}
                  >
                    <p className="font-semibold">即時確定</p>
                    <p className={`mt-0.5 ${!form.requiresApproval ? "text-zinc-300" : "text-zinc-500"}`}>
                      申込と同時に予約が確定します
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, requiresApproval: true }))}
                    className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                      form.requiresApproval
                        ? "border-zinc-900 bg-zinc-900 text-white"
                        : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                    }`}
                  >
                    <p className="font-semibold">承認制（Approved 待ち）</p>
                    <p className={`mt-0.5 ${form.requiresApproval ? "text-zinc-300" : "text-zinc-500"}`}>
                      管理画面で承認すると予約確定します
                    </p>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                <div>
                  <span className="block text-xs font-medium text-zinc-700">アクセントカラー</span>
                  <div className="mt-1.5 flex items-center gap-2">
                    {COLOR_PRESETS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, color: c }))}
                        className={`h-6 w-6 rounded-full transition ${
                          form.color === c ? "ring-2 ring-zinc-900 ring-offset-2" : ""
                        }`}
                        style={{ backgroundColor: c }}
                        aria-label={c}
                      />
                    ))}
                  </div>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-zinc-800">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm((prev) => ({ ...prev, isActive: e.target.checked }))}
                    className="h-4 w-4 rounded accent-zinc-900"
                  />
                  公開して予約を受け付ける
                </label>
              </div>

              <div className="flex justify-end gap-2 border-t border-zinc-100 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg px-4 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-5 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
                >
                  {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                  {editing ? "保存する" : "作成する"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
