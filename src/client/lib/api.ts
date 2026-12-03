import { Cause, Effect, Exit } from "effect"
import { FetchHttpClient } from "effect/http"
import { HttpApiClient } from "effect/http-api"
import { LunaCalApi } from "../../shared/api.ts"
import type { HostSettings } from "../../shared/schemas.ts"

export type LunaCalClient = HttpApiClient.ForApi<typeof LunaCalApi>

export class ApiClientError extends Error {
  readonly tag: string
  readonly loginUrl: string | null

  constructor(tag: string, message: string, loginUrl: string | null = null) {
    super(message)
    this.name = "ApiClientError"
    this.tag = tag
    this.loginUrl = loginUrl
  }
}

function toApiClientError(err: unknown): ApiClientError {
  if (err instanceof ApiClientError) {
    return err
  }
  if (typeof err === "object" && err !== null) {
    const record = err as Record<string, unknown>
    const tag = typeof record._tag === "string" ? record._tag : "UnknownError"
    const message =
      typeof record.message === "string" && record.message.trim().length > 0
        ? record.message
        : tag === "UnauthorizedError"
          ? "認証が必要です。"
          : "通信エラーが発生しました。"
    const loginUrl = typeof record.loginUrl === "string" ? record.loginUrl : null
    return new ApiClientError(tag, message, loginUrl)
  }
  return new ApiClientError("UnknownError", "通信エラーが発生しました。")
}

function getBaseUrl(): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin
  }
  return "http://localhost"
}

export async function runApi<A, E>(
  fn: (client: LunaCalClient) => Effect.Effect<A, E>
): Promise<A> {
  const program = Effect.gen(function* () {
    const client = yield* HttpApiClient.make(LunaCalApi, {
      baseUrl: getBaseUrl()
    })
    return yield* fn(client)
  }).pipe(Effect.provide(FetchHttpClient.layer))

  const exit = await Effect.runPromiseExit(program)
  if (Exit.isSuccess(exit)) {
    return exit.value
  }
  throw toApiClientError(Cause.squash(exit.cause))
}

export async function uploadHostAvatar(file: File): Promise<HostSettings> {
  const formData = new FormData()
  formData.append("file", file)

  const res = await fetch(`${getBaseUrl()}/api/admin/settings/avatar`, {
    method: "POST",
    body: formData
  })

  let data: unknown = null
  try {
    data = await res.json()
  } catch {
    data = null
  }

  if (!res.ok) {
    throw toApiClientError(data)
  }

  return data as HostSettings
}
