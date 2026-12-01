import { createRootRoute, Link, Outlet } from "@tanstack/react-router"
import { Calendar } from "lucide-react"

function NotFoundView() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-200 bg-white shadow-xs">
        <Calendar className="h-6 w-6 text-zinc-700" />
      </div>
      <h1 className="text-xl font-semibold text-zinc-900">ページが見つかりません</h1>
      <p className="mt-2 max-w-sm text-sm text-zinc-500">
        指定されたURLは存在しないか、移動した可能性があります。
      </p>
      <Link
        to="/"
        className="mt-6 inline-flex items-center rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-800"
      >
        トップページへ戻る
      </Link>
    </div>
  )
}

export const Route = createRootRoute({
  component: () => <Outlet />,
  notFoundComponent: NotFoundView
})
