import { Effect } from "effect"
import {
  applyOgpToHtml,
  buildBookingConfirmationOgp,
  buildDefaultOgp,
  buildEventTypeOgp,
  buildHomeOgp,
  buildNotFoundEventTypeOgp,
  type OgpMetadata
} from "../shared/ogp.ts"
import { dbGetEventTypeBySlug, dbGetHostSettings } from "./db/repository.ts"
import { makeWorkerEnvLayer } from "./env.ts"

export type OgpRouteMatch =
  | { readonly kind: "home" }
  | { readonly kind: "book"; readonly slug: string }
  | { readonly kind: "book-invalid" }
  | { readonly kind: "booking-confirmation" }

const BOOK_PATH_REGEX = /^\/book\/([^/]+)\/?$/
const BOOKING_CONFIRMATION_PATH_REGEX = /^\/bookings\/([^/]+)\/?$/

export function matchOgpRoute(pathname: string): OgpRouteMatch | null {
  if (pathname === "/") {
    return { kind: "home" }
  }

  const bookMatch = BOOK_PATH_REGEX.exec(pathname)
  if (bookMatch) {
    try {
      const slug = decodeURIComponent(bookMatch[1]!)
      if (slug.trim()) {
        return { kind: "book", slug }
      }
    } catch {
      return { kind: "book-invalid" }
    }
    return { kind: "book-invalid" }
  }

  if (BOOKING_CONFIRMATION_PATH_REGEX.test(pathname)) {
    return { kind: "booking-confirmation" }
  }

  return null
}

export async function resolveOgpMetadataForRoute(
  url: URL,
  route: OgpRouteMatch,
  env: Env
): Promise<OgpMetadata> {
  const { origin, pathname } = url

  if (route.kind === "booking-confirmation") {
    return buildBookingConfirmationOgp(origin, pathname)
  }

  if (route.kind === "book-invalid") {
    return buildNotFoundEventTypeOgp(origin, pathname)
  }

  const EnvLive = makeWorkerEnvLayer(() => env)

  if (route.kind === "home") {
    const result = await Effect.runPromise(
      dbGetHostSettings().pipe(Effect.provide(EnvLive), Effect.result)
    )
    if (result._tag === "Success") {
      return buildHomeOgp(origin, result.success)
    }
    return buildDefaultOgp(origin, "/")
  }

  const result = await Effect.runPromise(
    Effect.all([
      dbGetHostSettings(),
      dbGetEventTypeBySlug(route.slug, { activeOnly: true })
    ]).pipe(Effect.provide(EnvLive), Effect.result)
  )

  if (result._tag === "Failure") {
    return buildDefaultOgp(origin, pathname)
  }

  const [host, eventType] = result.success
  if (!eventType) {
    return buildNotFoundEventTypeOgp(origin, pathname)
  }

  return buildEventTypeOgp(origin, host, eventType)
}

async function fetchSpaIndexHtml(request: Request, assets: Fetcher): Promise<Response> {
  const indexUrl = new URL("/", request.url)
  const headers = new Headers()
  headers.set("accept", "text/html,application/xhtml+xml")
  return assets.fetch(
    new Request(indexUrl.toString(), {
      method: "GET",
      headers
    })
  )
}

export async function handleOgpPageRequest(request: Request, env: Env): Promise<Response> {
  if (!env.ASSETS) {
    return new Response("Not Found", { status: 404 })
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    return env.ASSETS.fetch(request)
  }

  const url = new URL(request.url)
  const route = matchOgpRoute(url.pathname)
  if (!route) {
    return env.ASSETS.fetch(request)
  }

  const [assetResponse, metadata] = await Promise.all([
    fetchSpaIndexHtml(request, env.ASSETS),
    resolveOgpMetadataForRoute(url, route, env)
  ])

  const contentType = assetResponse.headers.get("content-type")?.toLowerCase() ?? ""
  if (!assetResponse.ok || !contentType.includes("text/html")) {
    return assetResponse
  }

  const html = await assetResponse.text()
  const rewrittenHtml = applyOgpToHtml(html, metadata)

  const headers = new Headers(assetResponse.headers)
  headers.delete("etag")
  headers.delete("content-length")
  headers.set("content-type", "text/html; charset=utf-8")
  headers.set("cache-control", "no-cache")

  return new Response(request.method === "HEAD" ? null : rewrittenHtml, {
    status: assetResponse.status,
    headers
  })
}
