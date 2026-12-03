import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { AlertCircle, Loader2, Plus } from "lucide-react"
import { useState } from "react"
import type { EventType } from "../../../shared/schemas.ts"
import { EventTypeCard } from "../../components/admin/event-types/EventTypeCard.tsx"
import { EventTypeFormModal } from "../../components/admin/event-types/EventTypeFormModal.tsx"
import {
  DEFAULT_EVENT_TYPE_FORM,
  type EventTypeFormState
} from "../../components/admin/event-types/types.ts"
import { ApiClientError, runApi } from "../../lib/api.ts"

export const Route = createFileRoute("/admin/event-types")({
  component: AdminEventTypesPage
})

function AdminEventTypesPage() {
  const queryClient = useQueryClient()
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<EventType | null>(null)
  const [modalInitialForm, setModalInitialForm] =
    useState<EventTypeFormState>(DEFAULT_EVENT_TYPE_FORM)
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
    setModalInitialForm({
      ...DEFAULT_EVENT_TYPE_FORM,
      availabilityScheduleId: defaultScheduleId
    })
    setFormError(null)
    setModalOpen(true)
  }

  const openEditModal = (et: EventType) => {
    setEditing(et)
    setModalInitialForm({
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
    setFormError(null)
    setModalOpen(true)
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
            予約ページに公開するミーティング枠（所要時間・会議場所・受付条件）を管理します。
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
              <EventTypeCard
                key={et.id}
                eventType={et}
                scheduleName={scheduleNameById.get(et.availabilityScheduleId) ?? "基本スケジュール"}
                copied={copiedId === et.id}
                onToggleActive={(isActive) =>
                  updateMutation.mutate({ id: et.id, payload: { isActive } })
                }
                onCopyLink={() => handleCopyBookingLink(et)}
                onEdit={() => openEditModal(et)}
                onDelete={() => {
                  if (window.confirm(`「${et.title}」を削除しますか？`)) {
                    deleteMutation.mutate(et.id)
                  }
                }}
              />
            ))}
          </div>
        )}
      </div>

      {modalOpen && (
        <EventTypeFormModal
          key={editing?.id ?? "new"}
          editing={editing}
          initialForm={modalInitialForm}
          schedules={schedules}
          isSaving={isSaving}
          serverError={formError}
          onClose={() => setModalOpen(false)}
          onSubmit={(payload) => {
            setFormError(null)
            if (editing) {
              updateMutation.mutate({ id: editing.id, payload })
            } else {
              createMutation.mutate(payload)
            }
          }}
        />
      )}
    </div>
  )
}
