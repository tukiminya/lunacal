import { Effect, Layer, Scheduler } from "effect"
import { HttpRouter, HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"
import { LunacalApi } from "../shared/api.ts"
import { AdminHandlersLive } from "./api/adminHandlers.ts"
import { PublicHandlersLive } from "./api/publicHandlers.ts"
import {
  CloudflareAccessMiddlewareLive,
  verifyCloudflareAccess
} from "./auth/cloudflareAccess.ts"
import { makeWorkerEnvLayer, type Env } from "./env.ts"
import { completeGoogleOAuthCallback } from "./google/calendar.ts"

const SyncSchedulerLive = Layer.succeed(
  Scheduler.Scheduler,
  new Scheduler.MixedScheduler("sync")
)

function redirectResponse(location: string): HttpServerResponse.HttpServerResponse {
  return HttpServerResponse.empty({
    status: 302,
    headers: { location }
  })
}

export function createApiWebHandler(getEnv: () => Env) {
  const EnvLive = makeWorkerEnvLayer(getEnv)

  const GoogleOAuthCallbackRoute = HttpRouter.add(
    "GET",
    "/api/admin/google/callback",
    Effect.gen(function* () {
      const req = yield* HttpServerRequest.HttpServerRequest
      const env = getEnv()

      const authResult = yield* verifyCloudflareAccess({
        env,
        headers: {
          "cf-access-jwt-assertion": req.headers["cf-access-jwt-assertion"],
          cookie: req.headers["cookie"]
        }
      }).pipe(Effect.result)

      if (authResult._tag === "Failure") {
        return redirectResponse("/admin")
      }

      const url = new URL(req.originalUrl)
      const oauthError = url.searchParams.get("error")
      if (oauthError) {
        const msg =
          oauthError === "access_denied"
            ? "Google アカウントの連携がキャンセルされました。"
            : `Google 認証エラー: ${oauthError}`
        return redirectResponse(`/admin/calendars?error=${encodeURIComponent(msg)}`)
      }

      const code = url.searchParams.get("code")?.trim() ?? ""
      const state = url.searchParams.get("state")?.trim() ?? ""
      if (!code || !state) {
        return redirectResponse(
          `/admin/calendars?error=${encodeURIComponent("認証コードまたは state が不足しています。")}`
        )
      }

      const completed = yield* completeGoogleOAuthCallback({
        code,
        state,
        adminEmail: authResult.success.email
      }).pipe(Effect.provide(EnvLive), Effect.result)

      if (completed._tag === "Failure") {
        return redirectResponse(
          `/admin/calendars?error=${encodeURIComponent(completed.failure.message)}`
        )
      }

      return redirectResponse(
        `/admin/calendars?connected=${encodeURIComponent(completed.success.email)}`
      )
    })
  )

  const HandlersLive = Layer.mergeAll(PublicHandlersLive, AdminHandlersLive).pipe(
    Layer.provide(CloudflareAccessMiddlewareLive),
    Layer.provide(EnvLive)
  )

  const ApiLive = Layer.mergeAll(
    HttpApiBuilder.layer(LunacalApi).pipe(
      Layer.provide(HandlersLive),
      HttpRouter.provideRequest(EnvLive)
    ),
    GoogleOAuthCallbackRoute
  ).pipe(
    Layer.provide(HttpServer.layerServices),
    Layer.provideMerge(SyncSchedulerLive)
  )

  return HttpRouter.toWebHandler(ApiLive, { disableLogger: true })
}
