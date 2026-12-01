import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import {
  AlertCircle,
  CalendarPlus,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Plus,
  RefreshCw,
  Trash2
} from "lucide-react"
import { useEffect, useState } from "react"
import type { GoogleCalendarAccount } from "../../../shared/schemas.ts"
import { ApiClientError, runApi } from "../../lib/api.ts"

export const Route = createFileRoute("/admin/calendars")({
  component: AdminCalendarsPage
})

function AdminCalendarsPage() {
  const queryClient = useQueryClient()
  const [flashConnected, setFlashConnected] = useState<string | null>(null)
  const [flashError, setFlashError] = useState<string | null>(null)
  const [copiedRedirect, setCopiedRedirect] = useState(false)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const connected = params.get("connected")
    const error = params.get("error")
    if (connected) setFlashConnected(connected)
    if (error) setFlashError(error)
    if (connected || error) {
      window.history.replaceState({}, "", window.location.pathname)
    }
  }, [])

  const overviewQuery = useQuery({
    queryKey: ["admin", "google", "accounts"],
    queryFn: () => runApi((client) => client.admin.listGoogleAccounts())
  })

  const connectMutation = useMutation({
    mutationFn: () => runApi((client) => client.admin.createGoogleAuthUrl()),
    onSuccess: ({ url }) => {
      window.location.href = url
    },
    onError: (err) => {
      setFlashError(
        err instanceof ApiClientError ? err.message : "Google 連携の開始に失敗しました。"
      )
    }
  })

  const syncMutation = useMutation({
    mutationFn: (id: string) =>
      runApi((client) => client.admin.syncGoogleAccount({ params: { id } })),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "google", "accounts"] })
      setFlashError(null)
    },
    onError: (err) => {
      setFlashError(err instanceof ApiClientError ? err.message : "同期に失敗しました。")
    }
  })

  const updateAccountMutation = useMutation({
    mutationFn: ({
      id,
      payload
    }: {
      id: string
      payload: { isWriteTarget?: boolean; writeCalendarId?: string }
    }) => runApi((client) => client.admin.updateGoogleAccount({ params: { id }, payload })),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "google", "accounts"] })
    },
    onError: (err) => {
      setFlashError(err instanceof ApiClientError ? err.message : "設定の更新に失敗しました。")
    }
  })

  const disconnectMutation = useMutation({
    mutationFn: (id: string) =>
      runApi((client) => client.admin.disconnectGoogleAccount({ params: { id } })),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "google", "accounts"] })
    },
    onError: (err) => {
      setFlashError(err instanceof ApiClientError ? err.message : "連携解除に失敗しました。")
    }
  })

  const toggleCalendarMutation = useMutation({
    mutationFn: ({ id, checkConflicts }: { id: string; checkConflicts: boolean }) =>
      runApi((client) =>
        client.admin.updateGoogleCalendar({
          params: { id },
          payload: { checkConflicts }
        })
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "google", "accounts"] })
    },
    onError: (err) => {
      setFlashError(err instanceof ApiClientError ? err.message : "カレンダー設定の更新に失敗しました。")
    }
  })

  const handleCopyRedirectUri = async (uri: string) => {
    try {
      await navigator.clipboard.writeText(uri)
      setCopiedRedirect(true)
      setTimeout(() => setCopiedRedirect(false), 1800)
    } catch {
      // ignore
    }
  }

  const data = overviewQuery.data

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900">
            Google Calendar 連携
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            複数の Google アカウントを連携し、既存予定との衝突チェックおよび新規予約の自動登録を行えます。
          </p>
        </div>

        <button
          type="button"
          disabled={!data?.configured || connectMutation.isPending}
          onClick={() => {
            setFlashError(null)
            connectMutation.mutate()
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {connectMutation.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Plus className="h-4 w-4" />
          )}
          Google アカウントを追加連携
        </button>
      </div>

      {flashConnected && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>Google アカウント（{flashConnected}）を連携しました。</span>
        </div>
      )}

      {flashError && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{flashError}</span>
        </div>
      )}

      {overviewQuery.isLoading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
        </div>
      ) : !data ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          連携情報の取得に失敗しました。
        </div>
      ) : (
        <>
          {!data.configured && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-5 text-sm text-amber-900">
              <p className="font-semibold">Google OAuth クレデンシャルが未設定です</p>
              <p className="mt-1 text-xs leading-relaxed text-amber-800">
                Google Cloud Console で OAuth 2.0 クライアント ID を作成し、
                <code className="mx-1 rounded bg-amber-100 px-1.5 py-0.5 font-mono">
                  GOOGLE_CLIENT_ID
                </code>
                および
                <code className="mx-1 rounded bg-amber-100 px-1.5 py-0.5 font-mono">
                  GOOGLE_CLIENT_SECRET
                </code>
                をローカルの <code className="font-mono">.dev.vars</code> または Cloudflare Worker
                のシークレットに設定してください。
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs">
                <span className="font-medium text-zinc-500">承認済みリダイレクト URI:</span>
                <code className="font-mono text-zinc-900">{data.redirectUriHint}</code>
                <button
                  type="button"
                  onClick={() => handleCopyRedirectUri(data.redirectUriHint)}
                  className="ml-auto inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  {copiedRedirect ? (
                    <Check className="h-3 w-3 text-emerald-600" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {copiedRedirect ? "コピー済" : "コピー"}
                </button>
              </div>
            </div>
          )}

          {data.accounts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-300 bg-white px-6 py-14 text-center">
              <CalendarPlus className="mx-auto h-8 w-8 text-zinc-300" />
              <p className="mt-3 text-sm font-medium text-zinc-700">
                連携済みの Google アカウントはありません
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                仕事用・個人用など複数の Google アカウントを追加して、すべての予定を横断チェックできます。
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {data.accounts.map((account) => (
                <GoogleAccountCard
                  key={account.id}
                  account={account}
                  isSyncing={syncMutation.isPending && syncMutation.variables === account.id}
                  onSync={() => syncMutation.mutate(account.id)}
                  onUpdateAccount={(payload) =>
                    updateAccountMutation.mutate({ id: account.id, payload })
                  }
                  onDisconnect={() => {
                    if (
                      window.confirm(
                        `Google アカウント（${account.email}）の連携を解除しますか？`
                      )
                    ) {
                      disconnectMutation.mutate(account.id)
                    }
                  }}
                  onToggleCalendar={(calendarRowId, checkConflicts) =>
                    toggleCalendarMutation.mutate({ id: calendarRowId, checkConflicts })
                  }
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}

function GoogleAccountCard({
  account,
  isSyncing,
  onSync,
  onUpdateAccount,
  onDisconnect,
  onToggleCalendar
}: {
  readonly account: GoogleCalendarAccount
  readonly isSyncing: boolean
  readonly onSync: () => void
  readonly onUpdateAccount: (payload: { isWriteTarget?: boolean; writeCalendarId?: string }) => void
  readonly onDisconnect: () => void
  readonly onToggleCalendar: (calendarRowId: string, checkConflicts: boolean) => void
}) {
  const writableCalendars = account.calendars.filter(
    (c) => c.accessRole === "owner" || c.accessRole === "writer"
  )

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white shadow-2xs">
      <div className="flex flex-col gap-3 border-b border-zinc-100 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-zinc-900">{account.email}</h2>
            {account.isWriteTarget && (
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200">
                予約の登録先
              </span>
            )}
          </div>
          {account.displayName && account.displayName !== account.email && (
            <p className="mt-0.5 text-xs text-zinc-500">{account.displayName}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isSyncing}
            onClick={onSync}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin" : ""}`} />
            再同期
          </button>
          <button
            type="button"
            onClick={onDisconnect}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
          >
            <Trash2 className="h-3.5 w-3.5" />
            連携解除
          </button>
        </div>
      </div>

      {/* Write target configuration */}
      <div className="border-b border-zinc-100 bg-zinc-50/60 px-5 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-zinc-800">
            <input
              type="checkbox"
              checked={account.isWriteTarget}
              onChange={(e) => onUpdateAccount({ isWriteTarget: e.target.checked })}
              className="h-4 w-4 rounded accent-zinc-900"
            />
            新規予約をこのアカウントのカレンダーに自動登録する
          </label>

          {account.isWriteTarget && writableCalendars.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-500">登録先カレンダー:</span>
              <select
                value={account.writeCalendarId}
                onChange={(e) => onUpdateAccount({ writeCalendarId: e.target.value })}
                className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs text-zinc-800 outline-none focus:border-zinc-900"
              >
                <option value="primary">プライマリカレンダー (primary)</option>
                {writableCalendars.map((cal) => (
                  <option key={cal.id} value={cal.calendarId}>
                    {cal.summary}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Conflict check calendars */}
      <div className="p-5">
        <p className="text-xs font-semibold text-zinc-600">
          空き枠の重複チェック対象（チェックしたカレンダーの予定時間帯は予約不可になります）
        </p>

        {account.calendars.length === 0 ? (
          <p className="mt-3 text-xs text-zinc-400">
            カレンダーが見つかりません。「再同期」をお試しください。
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {account.calendars.map((cal) => (
              <label
                key={cal.id}
                className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-zinc-100 px-3.5 py-2.5 transition hover:bg-zinc-50"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={cal.checkConflicts}
                    onChange={(e) => onToggleCalendar(cal.id, e.target.checked)}
                    className="h-4 w-4 rounded accent-zinc-900"
                  />
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: cal.backgroundColor }}
                  />
                  <span className="truncate text-sm text-zinc-900">{cal.summary}</span>
                  {cal.isPrimary && (
                    <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-500">
                      メイン
                    </span>
                  )}
                </div>
                <span className="shrink-0 text-[11px] text-zinc-400">{cal.accessRole}</span>
              </label>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
