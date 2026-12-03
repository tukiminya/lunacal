import { useQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import { ArrowRight, Clock, Globe, Shield } from "lucide-react"
import { formatDurationBadge } from "../../shared/duration.ts"
import { HostAvatar } from "../components/HostAvatar.tsx"
import { LocationDisplay } from "../components/LocationDisplay.tsx"
import { Logo } from "../components/Logo.tsx"
import { runApi } from "../lib/api.ts"

export const Route = createFileRoute("/")({
  component: PublicHomePage
})

function PublicHomePage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["public", "profile"],
    queryFn: () => runApi((client) => client.public.getProfile())
  })

  return (
    <div className="min-h-screen bg-zinc-50">
      <header className="border-b border-zinc-200/80 bg-white/80 backdrop-blur-sm">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link to="/" className="flex items-center transition hover:opacity-80" aria-label="LunaCal">
            <Logo className="h-5 w-auto" />
          </Link>
          <Link
            to="/admin"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:border-zinc-300 hover:bg-zinc-50"
          >
            <Shield className="h-3.5 w-3.5 text-zinc-500" />
            管理画面
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        {isLoading ? (
          <div className="space-y-6">
            <div className="flex flex-col items-center gap-3">
              <div className="h-16 w-16 animate-pulse rounded-full bg-zinc-200" />
              <div className="h-6 w-40 animate-pulse rounded bg-zinc-200" />
              <div className="h-4 w-72 animate-pulse rounded bg-zinc-200" />
            </div>
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-28 animate-pulse rounded-2xl border border-zinc-200 bg-white"
                />
              ))}
            </div>
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-sm text-rose-700">
            予約ページを読み込めませんでした。時間をおいて再度お試しください。
          </div>
        ) : data ? (
          <div>
            <div className="mb-10 flex flex-col items-center text-center">
              <HostAvatar
                name={data.host.name}
                avatarUrl={data.host.avatarUrl}
                size="lg"
                className="shadow-sm ring-4 ring-white"
              />
              <h1 className="mt-4 text-2xl font-bold tracking-tight text-zinc-900">
                {data.host.name}
              </h1>
              {data.host.bio && (
                <p className="mt-2 max-w-lg text-sm leading-relaxed text-zinc-600">
                  {data.host.bio}
                </p>
              )}
              <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs text-zinc-500">
                <Globe className="h-3.5 w-3.5" />
                <span>タイムゾーン: {data.host.timezone}</span>
              </div>
            </div>

            {data.eventTypes.length === 0 ? (
              <div className="rounded-2xl border border-zinc-200 bg-white p-10 text-center">
                <p className="text-sm font-medium text-zinc-700">
                  現在受付中の予約メニューはありません。
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  管理画面から予約メニューを作成・公開してください。
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {data.eventTypes.map((et) => (
                  <Link
                    key={et.id}
                    to="/book/$slug"
                    params={{ slug: et.slug }}
                    className="group relative flex items-center justify-between gap-4 overflow-hidden rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-2xs transition hover:border-zinc-300 hover:shadow-sm"
                  >
                    <div
                      className="absolute inset-y-0 left-0 w-1"
                      style={{ backgroundColor: et.color }}
                    />
                    <div className="min-w-0 pl-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-semibold text-zinc-900 group-hover:text-zinc-700">
                          {et.title}
                        </h2>
                        <span className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-700">
                          <Clock className="h-3 w-3 text-zinc-500" />
                          {formatDurationBadge(et.durationMinutes, et.durationOptions)}
                        </span>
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
                      </div>
                      {et.description && (
                        <p className="mt-1.5 line-clamp-2 text-sm text-zinc-600">
                          {et.description}
                        </p>
                      )}
                      {(et.locationType === "google_meet" || et.location) && (
                        <div className="mt-2.5 flex items-center text-xs text-zinc-500">
                          <LocationDisplay
                            locationType={et.locationType}
                            location={et.location}
                          />
                        </div>
                      )}
                    </div>
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-zinc-200 text-zinc-500 transition group-hover:border-zinc-900 group-hover:bg-zinc-900 group-hover:text-white">
                      <ArrowRight className="h-4 w-4" />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </main>
    </div>
  )
}
