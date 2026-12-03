import { useQuery } from "@tanstack/react-query"
import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router"
import {
  CalendarClock,
  CalendarSync,
  Clock,
  ExternalLink,
  Layers,
  Loader2,
  Lock,
  Settings,
  ShieldAlert,
  ShieldCheck
} from "lucide-react"
import { Logo } from "../components/Logo.tsx"
import { ApiClientError, runApi } from "../lib/api.ts"

export const Route = createFileRoute("/admin")({
  component: AdminLayout
})

const NAV_ITEMS = [
  { to: "/admin", label: "予約一覧", icon: CalendarClock, exact: true },
  { to: "/admin/event-types", label: "予約メニュー", icon: Layers, exact: false },
  { to: "/admin/availability", label: "受付時間", icon: Clock, exact: false },
  { to: "/admin/calendars", label: "カレンダー連携", icon: CalendarSync, exact: false },
  { to: "/admin/settings", label: "設定", icon: Settings, exact: false }
] as const

function AdminLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname })

  const meQuery = useQuery({
    queryKey: ["admin", "me"],
    queryFn: () => runApi((client) => client.admin.getMe()),
    staleTime: 60_000
  })

  if (meQuery.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
          <p className="text-xs text-zinc-500">Cloudflare Access 認証を確認しています...</p>
        </div>
      </div>
    )
  }

  if (meQuery.error || !meQuery.data) {
    const err = meQuery.error instanceof ApiClientError ? meQuery.error : null
    const isForbidden = err?.tag === "ForbiddenError"
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-4">
        <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-8 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-100 text-zinc-700">
            {isForbidden ? <ShieldAlert className="h-6 w-6 text-rose-600" /> : <Lock className="h-6 w-6" />}
          </div>
          <h1 className="mt-4 text-lg font-bold text-zinc-900">
            {isForbidden ? "アクセス権限がありません" : "管理者ログインが必要です"}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-zinc-600">
            {err?.message ?? "Cloudflare Access を通じてログインしてください。"}
          </p>

          <div className="mt-6 flex flex-col gap-2.5">
            {err?.loginUrl && (
              <a
                href={window.location.href}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-zinc-800"
              >
                <ShieldCheck className="h-4 w-4" />
                Cloudflare Access でログイン
              </a>
            )}
            <button
              type="button"
              onClick={() => meQuery.refetch()}
              className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50"
            >
              再確認する
            </button>
            <Link
              to="/"
              className="mt-1 text-xs text-zinc-500 underline-offset-4 hover:text-zinc-900 hover:underline"
            >
              公開予約ページへ戻る
            </Link>
          </div>
        </div>
      </div>
    )
  }

  const session = meQuery.data

  return (
    <div className="min-h-screen bg-zinc-50 lg:flex">
      {/* Sidebar */}
      <aside className="border-b border-zinc-200 bg-white lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between px-5 py-4 lg:border-b lg:border-zinc-100">
          <Link
            to="/admin"
            className="flex items-center gap-2 transition hover:opacity-80"
            aria-label="LunaCal Admin"
          >
            <Logo className="h-5 w-auto" />
            <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-[11px] font-semibold text-zinc-600">
              Admin
            </span>
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900"
            title="公開予約ページを開く"
          >
            <span>公開ページ</span>
            <ExternalLink className="h-3 w-3" />
          </Link>
        </div>

        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-1 lg:flex-col lg:p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const isActive = item.exact
              ? pathname === item.to || pathname === `${item.to}/`
              : pathname.startsWith(item.to)
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive
                    ? "bg-zinc-900 text-white"
                    : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            )
          })}
        </nav>

        <div className="hidden border-t border-zinc-100 p-4 lg:block">
          <div className="flex items-center gap-2">
            {session.authMode === "cloudflare-access" ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200/80">
                <ShieldCheck className="h-3 w-3" />
                Cloudflare Access
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 ring-1 ring-amber-200/80">
                <ShieldAlert className="h-3 w-3" />
                Local Dev Bypass
              </span>
            )}
          </div>
          <p className="mt-2 truncate text-xs text-zinc-600" title={session.email}>
            {session.email}
          </p>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-5 sm:p-8">
        <div className="mx-auto max-w-5xl">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
