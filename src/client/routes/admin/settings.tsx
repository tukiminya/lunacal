import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { AlertCircle, Check, Loader2, Save } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { ApiClientError, runApi } from "../../lib/api.ts"
import { getTimezoneOptions } from "../../lib/date.ts"

export const Route = createFileRoute("/admin/settings")({
  component: AdminSettingsPage
})

function AdminSettingsPage() {
  const queryClient = useQueryClient()

  const [name, setName] = useState("")
  const [brandName, setBrandName] = useState("")
  const [bio, setBio] = useState("")
  const [email, setEmail] = useState("")
  const [timezone, setTimezone] = useState("Asia/Tokyo")
  const [saved, setSaved] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const settingsQuery = useQuery({
    queryKey: ["admin", "settings"],
    queryFn: () => runApi((client) => client.admin.getSettings())
  })

  useEffect(() => {
    if (settingsQuery.data) {
      setName(settingsQuery.data.name)
      setBrandName(settingsQuery.data.brandName)
      setBio(settingsQuery.data.bio)
      setEmail(settingsQuery.data.email)
      setTimezone(settingsQuery.data.timezone)
    }
  }, [settingsQuery.data])

  const timezoneOptions = useMemo(() => getTimezoneOptions(timezone), [timezone])

  const saveMutation = useMutation({
    mutationFn: () =>
      runApi((client) =>
        client.admin.updateSettings({
          payload: { name, brandName, bio, email, timezone }
        })
      ),
    onSuccess: (updated) => {
      queryClient.setQueryData(["admin", "settings"], updated)
      queryClient.invalidateQueries({ queryKey: ["public", "profile"] })
      queryClient.invalidateQueries({ queryKey: ["admin", "availability"] })
      setErrorMsg(null)
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : "設定の保存に失敗しました。")
    }
  })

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

  return (
    <div className="max-w-2xl">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-zinc-900">ホスト設定</h1>
        <p className="mt-1 text-sm text-zinc-500">
          公開予約ページに表示されるプロフィール情報と基準タイムゾーンを設定します。
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="mt-6 space-y-5 rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xs"
      >
        {errorMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div>
          <label htmlFor="host-name" className="block text-sm font-medium text-zinc-800">
            ホスト表示名 *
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
          <label htmlFor="brand-name" className="block text-sm font-medium text-zinc-800">
            サービス / ブランド名 *
          </label>
          <input
            id="brand-name"
            type="text"
            required
            value={brandName}
            onChange={(e) => setBrandName(e.target.value)}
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
          <label htmlFor="host-email" className="block text-sm font-medium text-zinc-800">
            連絡先メールアドレス
          </label>
          <input
            id="host-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm outline-none focus:border-zinc-900"
          />
        </div>

        <div>
          <label htmlFor="host-tz" className="block text-sm font-medium text-zinc-800">
            ホストの基準タイムゾーン *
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
