import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { AlertCircle, Check, Loader2, Save, Trash2, Upload } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"
import { HostAvatar } from "../../components/HostAvatar.tsx"
import { ApiClientError, runApi, uploadHostAvatar } from "../../lib/api.ts"
import { getTimezoneOptions } from "../../lib/date.ts"

const MAX_AVATAR_BYTES = 5 * 1024 * 1024
const ACCEPTED_AVATAR_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/gif"
])

export const Route = createFileRoute("/admin/settings")({
  component: AdminSettingsPage
})

function AdminSettingsPage() {
  const queryClient = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [name, setName] = useState("")
  const [bio, setBio] = useState("")
  const [timezone, setTimezone] = useState("Asia/Tokyo")
  const [saved, setSaved] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [avatarMsg, setAvatarMsg] = useState<string | null>(null)
  const [avatarError, setAvatarError] = useState<string | null>(null)

  const settingsQuery = useQuery({
    queryKey: ["admin", "settings"],
    queryFn: () => runApi((client) => client.admin.getSettings())
  })

  useEffect(() => {
    if (settingsQuery.data) {
      setName(settingsQuery.data.name)
      setBio(settingsQuery.data.bio)
      setTimezone(settingsQuery.data.timezone)
    }
  }, [settingsQuery.data])

  const timezoneOptions = useMemo(() => getTimezoneOptions(timezone), [timezone])

  const saveMutation = useMutation({
    mutationFn: () =>
      runApi((client) =>
        client.admin.updateSettings({
          payload: { name, bio, timezone }
        })
      ),
    onSuccess: (updated) => {
      queryClient.setQueryData(["admin", "settings"], updated)
      queryClient.invalidateQueries({ queryKey: ["public", "profile"] })
      queryClient.invalidateQueries({ queryKey: ["public", "event-type"] })
      queryClient.invalidateQueries({ queryKey: ["admin", "availability"] })
      setErrorMsg(null)
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : "設定の保存に失敗しました。")
    }
  })

  const uploadAvatarMutation = useMutation({
    mutationFn: (file: File) => uploadHostAvatar(file),
    onSuccess: (updated) => {
      queryClient.setQueryData(["admin", "settings"], updated)
      queryClient.invalidateQueries({ queryKey: ["public", "profile"] })
      queryClient.invalidateQueries({ queryKey: ["public", "event-type"] })
      setAvatarError(null)
      setAvatarMsg("AVIF 形式でアイコンを保存しました。")
      setTimeout(() => setAvatarMsg(null), 3000)
    },
    onError: (err) => {
      setAvatarMsg(null)
      setAvatarError(
        err instanceof ApiClientError ? err.message : "アイコンのアップロードに失敗しました。"
      )
    }
  })

  const deleteAvatarMutation = useMutation({
    mutationFn: () => runApi((client) => client.admin.deleteAvatar()),
    onSuccess: (updated) => {
      queryClient.setQueryData(["admin", "settings"], updated)
      queryClient.invalidateQueries({ queryKey: ["public", "profile"] })
      queryClient.invalidateQueries({ queryKey: ["public", "event-type"] })
      setAvatarError(null)
      setAvatarMsg("アイコンを削除しました。")
      setTimeout(() => setAvatarMsg(null), 3000)
    },
    onError: (err) => {
      setAvatarMsg(null)
      setAvatarError(err instanceof ApiClientError ? err.message : "アイコンの削除に失敗しました。")
    }
  })

  const handleAvatarFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return

    setAvatarError(null)
    setAvatarMsg(null)

    if (!ACCEPTED_AVATAR_TYPES.has(file.type.toLowerCase())) {
      setAvatarError("対応している画像形式は JPEG / PNG / WebP / AVIF / GIF です。")
      return
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setAvatarError("画像サイズは 5MB 以下にしてください。")
      return
    }

    uploadAvatarMutation.mutate(file)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    saveMutation.mutate()
  }

  if (settingsQuery.isLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
      </div>
    )
  }

  const avatarUrl = settingsQuery.data?.avatarUrl ?? null
  const isAvatarBusy = uploadAvatarMutation.isPending || deleteAvatarMutation.isPending

  return (
    <div className="max-w-2xl">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-zinc-900">プロフィール設定</h1>
        <p className="mt-1 text-sm text-zinc-500">
          公開予約ページに表示されるプロフィール情報と基準タイムゾーンを設定します。
        </p>
      </div>

      <section className="mt-6 rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xs">
        <h2 className="text-sm font-medium text-zinc-800">プロフィールアイコン</h2>
        <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
          <HostAvatar
            name={name || "Owner"}
            avatarUrl={avatarUrl}
            size="lg"
            className="ring-1 ring-zinc-200"
          />
          <div className="flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
                onChange={handleAvatarFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={isAvatarBusy}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 transition hover:bg-zinc-50 disabled:opacity-60"
              >
                {uploadAvatarMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                {uploadAvatarMutation.isPending ? "AVIF 圧縮・アップロード中..." : "画像をアップロード"}
              </button>

              {avatarUrl && (
                <button
                  type="button"
                  disabled={isAvatarBusy}
                  onClick={() => deleteAvatarMutation.mutate()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-2 text-xs font-medium text-zinc-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-60"
                >
                  {deleteAvatarMutation.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  削除
                </button>
              )}
            </div>
            <p className="text-xs text-zinc-500">
              JPEG / PNG / WebP / AVIF / GIF（最大 5MB）。自動で 512×512 の AVIF 形式に圧縮し、圧縮後の画像のみデータベースに保存されます。
            </p>
          </div>
        </div>

        {avatarError && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{avatarError}</span>
          </div>
        )}

        {avatarMsg && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700">
            <Check className="h-4 w-4 shrink-0" />
            <span>{avatarMsg}</span>
          </div>
        )}
      </section>

      <form
        onSubmit={handleSubmit}
        className="mt-5 space-y-5 rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xs"
      >
        {errorMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div>
          <label htmlFor="host-name" className="block text-sm font-medium text-zinc-800">
            表示名 *
          </label>
          <input
            id="host-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm outline-none focus:border-zinc-900"
          />
        </div>

        <div>
          <label htmlFor="host-bio" className="block text-sm font-medium text-zinc-800">
            自己紹介 / 案内メッセージ
          </label>
          <textarea
            id="host-bio"
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm outline-none focus:border-zinc-900"
          />
        </div>

        <div>
          <label htmlFor="host-tz" className="block text-sm font-medium text-zinc-800">
            基準タイムゾーン *
          </label>
          <select
            id="host-tz"
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-zinc-900"
          >
            {timezoneOptions.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-zinc-500">
            受付時間の曜日・時間帯はこのタイムゾーンを基準に計算されます。
          </p>
        </div>

        <div className="flex justify-end border-t border-zinc-100 pt-4">
          <button
            type="submit"
            disabled={saveMutation.isPending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-5 py-2 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:opacity-60"
          >
            {saveMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : saved ? (
              <Check className="h-4 w-4 text-emerald-400" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            {saved ? "保存しました" : "設定を保存"}
          </button>
        </div>
      </form>
    </div>
  )
}
