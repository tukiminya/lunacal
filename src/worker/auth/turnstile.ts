import { Effect } from "effect"
import { BadRequestError } from "../../shared/errors.ts"
import { isViteDevelopment, readEnvString } from "../env.ts"

export const TURNSTILE_SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify"

export interface TurnstileEnv {
  readonly TURNSTILE_SITE_KEY?: string
  readonly TURNSTILE_SECRET_KEY?: string
}

export interface VerifyTurnstileOptions {
  readonly env: TurnstileEnv
  readonly token?: string | undefined
  readonly remoteIp?: string | undefined
  readonly isDev?: boolean
  readonly fetchImpl?: typeof fetch
}

interface TurnstileSiteverifyResponse {
  readonly success?: boolean
  readonly "error-codes"?: ReadonlyArray<string>
}

export function getPublicTurnstileSiteKey(
  env: TurnstileEnv,
  isDev: boolean = isViteDevelopment()
): string | null {
  if (isDev) {
    return null
  }
  const siteKey = readEnvString(env.TURNSTILE_SITE_KEY)
  return siteKey || null
}

export const verifyTurnstileToken = (
  options: VerifyTurnstileOptions
): Effect.Effect<void, BadRequestError> =>
  Effect.gen(function* () {
    const isDev = options.isDev ?? isViteDevelopment()
    if (isDev) {
      return
    }

    const siteKey = readEnvString(options.env.TURNSTILE_SITE_KEY)
    const secretKey = readEnvString(options.env.TURNSTILE_SECRET_KEY)
    if (!siteKey || !secretKey) {
      return yield* new BadRequestError({
        message:
          "ボット検証（Cloudflare Turnstile）が未設定です。TURNSTILE_SITE_KEY と TURNSTILE_SECRET_KEY を設定してください。"
      })
    }

    const token = (options.token ?? "").trim()
    if (!token) {
      return yield* new BadRequestError({
        message: "ボット検証（Turnstile）を完了してください。"
      })
    }

    const body = new URLSearchParams()
    body.set("secret", secretKey)
    body.set("response", token)
    const remoteIp = (options.remoteIp ?? "").trim()
    if (remoteIp) {
      body.set("remoteip", remoteIp)
    }
    body.set("idempotency_key", crypto.randomUUID())

    const fetchImpl = options.fetchImpl ?? fetch
    const response = yield* Effect.tryPromise({
      try: () =>
        fetchImpl(TURNSTILE_SITEVERIFY_URL, {
          method: "POST",
          headers: {
            "content-type": "application/x-www-form-urlencoded"
          },
          body
        }),
      catch: () =>
        new BadRequestError({
          message:
            "ボット検証サーバーとの通信に失敗しました。しばらくしてからもう一度お試しください。"
        })
    })

    if (!response.ok) {
      return yield* new BadRequestError({
        message: "ボット検証に失敗しました。もう一度お試しください。"
      })
    }

    const result = yield* Effect.tryPromise({
      try: () => response.json() as Promise<TurnstileSiteverifyResponse>,
      catch: () =>
        new BadRequestError({
          message: "ボット検証の結果を読み取れませんでした。もう一度お試しください。"
        })
    })

    if (result.success !== true) {
      return yield* new BadRequestError({
        message: "ボット検証に失敗しました。ページを再読み込みするか、もう一度お試しください。"
      })
    }
  })
