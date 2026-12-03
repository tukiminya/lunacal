import {
  createAuthorizationURL,
  refreshAccessToken,
  validateAuthorizationCode
} from "@better-auth/core/oauth2"
import { Effect } from "effect"
import { BadRequestError, InternalError } from "../../shared/errors.ts"
import {
  dbSyncGoogleCalendarsForAccount,
  dbUpdateGoogleAccountTokens,
  dbUpsertGoogleAccount,
  type GoogleAccountRecord
} from "../db/repository.ts"
import { readEnvString, WorkerEnv } from "../env.ts"

const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth"
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token"
const GOOGLE_USERINFO_ENDPOINT = "https://www.googleapis.com/oauth2/v3/userinfo"
export const GOOGLE_CALENDAR_API_BASE = "https://www.googleapis.com/calendar/v3"

export const GOOGLE_OAUTH_SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/calendar.events"
]

export const OAUTH_STATE_TTL_SECONDS = 600
const OAUTH_STATE_KEY_PREFIX = "oauth:google:state:"

export interface StoredOAuthState {
  readonly codeVerifier: string
  readonly adminEmail: string
  readonly redirectUri: string
  readonly createdAt: string
}

export interface OAuthStateStore {
  readonly put: (state: string, payload: StoredOAuthState, ttlSeconds: number) => Promise<void>
  readonly consume: (state: string) => Promise<StoredOAuthState | null>
}

export function createKvOAuthStateStore(kv: KVNamespace): OAuthStateStore {
  return {
    async put(state, payload, ttlSeconds) {
      await kv.put(`${OAUTH_STATE_KEY_PREFIX}${state}`, JSON.stringify(payload), {
        expirationTtl: ttlSeconds
      })
    },
    async consume(state) {
      const key = `${OAUTH_STATE_KEY_PREFIX}${state}`
      const raw = await kv.get(key)
      if (!raw) return null
      await kv.delete(key)
      try {
        const parsed = JSON.parse(raw) as Partial<StoredOAuthState>
        if (
          typeof parsed.codeVerifier === "string" &&
          typeof parsed.adminEmail === "string" &&
          typeof parsed.redirectUri === "string"
        ) {
          return {
            codeVerifier: parsed.codeVerifier,
            adminEmail: parsed.adminEmail,
            redirectUri: parsed.redirectUri,
            createdAt: typeof parsed.createdAt === "string" ? parsed.createdAt : ""
          }
        }
        return null
      } catch {
        return null
      }
    }
  }
}

function randomBase64Url(byteLength: number): string {
  const bytes = new Uint8Array(byteLength)
  crypto.getRandomValues(bytes)
  let binary = ""
  for (const b of bytes) {
    binary += String.fromCharCode(b)
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

export function isGoogleOAuthConfigured(env: {
  readonly GOOGLE_CLIENT_ID?: string
  readonly GOOGLE_CLIENT_SECRET?: string
}): boolean {
  return Boolean(readEnvString(env.GOOGLE_CLIENT_ID) && readEnvString(env.GOOGLE_CLIENT_SECRET))
}

export function resolveGoogleRedirectUri(
  requestUrl: string,
  env: { readonly GOOGLE_OAUTH_REDIRECT_URI?: string }
): string {
  const explicit = readEnvString(env.GOOGLE_OAUTH_REDIRECT_URI)
  if (explicit) return explicit
  const url = new URL(requestUrl)
  return `${url.origin}/api/admin/google/callback`
}

export async function createGoogleAuthUrlWithStore(options: {
  readonly env: {
    readonly GOOGLE_CLIENT_ID?: string
    readonly GOOGLE_CLIENT_SECRET?: string
    readonly GOOGLE_OAUTH_REDIRECT_URI?: string
  }
  readonly requestUrl: string
  readonly adminEmail: string
  readonly store: OAuthStateStore
}): Promise<{ readonly url: string; readonly state: string }> {
  const clientId = readEnvString(options.env.GOOGLE_CLIENT_ID)
  const clientSecret = readEnvString(options.env.GOOGLE_CLIENT_SECRET)
  const redirectURI = resolveGoogleRedirectUri(options.requestUrl, options.env)
  const state = randomBase64Url(24)
  const codeVerifier = randomBase64Url(48)

  await options.store.put(
    state,
    {
      codeVerifier,
      adminEmail: options.adminEmail,
      redirectUri: redirectURI,
      createdAt: new Date().toISOString()
    },
    OAUTH_STATE_TTL_SECONDS
  )

  const url = await createAuthorizationURL({
    id: "google",
    options: { clientId, clientSecret },
    authorizationEndpoint: GOOGLE_AUTH_ENDPOINT,
    state,
    codeVerifier,
    scopes: GOOGLE_OAUTH_SCOPES,
    redirectURI,
    accessType: "offline",
    prompt: "consent select_account"
  })

  return { url: url.toString(), state }
}

export const startGoogleOAuth = (
  requestUrl: string,
  adminEmail: string
): Effect.Effect<{ readonly url: string }, BadRequestError | InternalError, WorkerEnv> =>
  Effect.gen(function* () {
    const workerEnv = yield* WorkerEnv
    const env = workerEnv.get()

    if (!isGoogleOAuthConfigured(env)) {
      return yield* new BadRequestError({
        message:
          "Google OAuth が未設定です。GOOGLE_CLIENT_ID と GOOGLE_CLIENT_SECRET を設定してください。"
      })
    }
    if (!env.OAUTH_KV) {
      return yield* new InternalError({
        message: "OAUTH_KV バインディングが見つかりません。wrangler.jsonc を確認してください。"
      })
    }

    const store = createKvOAuthStateStore(env.OAUTH_KV)
    const { url } = yield* Effect.tryPromise({
      try: () =>
        createGoogleAuthUrlWithStore({
          env,
          requestUrl,
          adminEmail,
          store
        }),
      catch: (err) =>
        new InternalError({
          message: `Google OAuth URL の生成に失敗しました: ${err instanceof Error ? err.message : String(err)}`
        })
    })

    return { url }
  })

interface GoogleUserInfoResponse {
  readonly sub: string
  readonly email: string
  readonly name?: string
}

interface GoogleCalendarListResponse {
  readonly items?: ReadonlyArray<{
    readonly id: string
    readonly summary?: string
    readonly primary?: boolean
    readonly accessRole?: string
    readonly backgroundColor?: string
  }>
}

async function fetchGoogleUserInfo(accessToken: string): Promise<GoogleUserInfoResponse> {
  const res = await fetch(GOOGLE_USERINFO_ENDPOINT, {
    headers: { Authorization: `Bearer ${accessToken}` }
  })
  if (!res.ok) {
    throw new Error(`Google userinfo failed (${res.status})`)
  }
  const data = (await res.json()) as Partial<GoogleUserInfoResponse>
  if (!data.sub || !data.email) {
    throw new Error("Google userinfo response missing sub or email")
  }
  return {
    sub: data.sub,
    email: data.email,
    name: data.name ?? data.email
  }
}

export async function fetchGoogleCalendarList(accessToken: string) {
  const res = await fetch(
    `${GOOGLE_CALENDAR_API_BASE}/users/me/calendarList?minAccessRole=freeBusyReader`,
    {
      headers: { Authorization: `Bearer ${accessToken}` }
    }
  )
  if (!res.ok) {
    throw new Error(`Google calendarList failed (${res.status})`)
  }
  const data = (await res.json()) as GoogleCalendarListResponse
  return (data.items ?? []).map((item) => ({
    calendarId: item.id,
    summary: item.summary || item.id,
    isPrimary: Boolean(item.primary),
    accessRole: item.accessRole || "reader",
    backgroundColor: item.backgroundColor || "#2563eb"
  }))
}

export const getValidAccessToken = (
  account: GoogleAccountRecord
): Effect.Effect<string, InternalError, WorkerEnv> =>
  Effect.gen(function* () {
    const expiresMs = Date.parse(account.tokenExpiresAt)
    const nowMs = Date.now()
    if (!Number.isNaN(expiresMs) && expiresMs - nowMs > 60_000) {
      return account.accessToken
    }

    const workerEnv = yield* WorkerEnv
    const env = workerEnv.get()
    const clientId = readEnvString(env.GOOGLE_CLIENT_ID)
    const clientSecret = readEnvString(env.GOOGLE_CLIENT_SECRET)

    if (!account.refreshToken) {
      return yield* new InternalError({
        message: `Google アカウント (${account.email}) のリフレッシュトークンがありません。再連携してください。`
      })
    }
    if (!clientId || !clientSecret) {
      return yield* new InternalError({
        message: "GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET が未設定です。"
      })
    }

    const refreshed = yield* Effect.tryPromise({
      try: () =>
        refreshAccessToken({
          refreshToken: account.refreshToken,
          options: { clientId, clientSecret },
          tokenEndpoint: GOOGLE_TOKEN_ENDPOINT
        }),
      catch: (err) =>
        new InternalError({
          message: `Google アクセストークンの更新に失敗しました (${account.email}): ${err instanceof Error ? err.message : String(err)}`
        })
    })

    if (!refreshed.accessToken) {
      return yield* new InternalError({
        message: `Google から新しいアクセストークンが返されませんでした (${account.email})`
      })
    }

    const nextExpiresAt = (
      refreshed.accessTokenExpiresAt ?? new Date(Date.now() + 3500 * 1000)
    ).toISOString()

    yield* dbUpdateGoogleAccountTokens({
      id: account.id,
      accessToken: refreshed.accessToken,
      tokenExpiresAt: nextExpiresAt,
      refreshToken: refreshed.refreshToken
    })

    return refreshed.accessToken
  })

export const completeGoogleOAuthCallback = (input: {
  readonly code: string
  readonly state: string
  readonly adminEmail: string
}): Effect.Effect<{ readonly email: string }, BadRequestError | InternalError, WorkerEnv> =>
  Effect.gen(function* () {
    const workerEnv = yield* WorkerEnv
    const env = workerEnv.get()

    if (!isGoogleOAuthConfigured(env)) {
      return yield* new BadRequestError({
        message: "Google OAuth が未設定です。"
      })
    }
    if (!env.OAUTH_KV) {
      return yield* new InternalError({
        message: "OAUTH_KV バインディングが見つかりません。"
      })
    }

    const store = createKvOAuthStateStore(env.OAUTH_KV)
    const storedState = yield* Effect.tryPromise({
      try: () => store.consume(input.state),
      catch: () => new InternalError({ message: "OAuth state の読み取りに失敗しました。" })
    })

    if (!storedState) {
      return yield* new BadRequestError({
        message: "OAuth state が無効または期限切れです。もう一度連携をやり直してください。"
      })
    }

    if (storedState.adminEmail.toLowerCase() !== input.adminEmail.toLowerCase()) {
      return yield* new BadRequestError({
        message: "OAuth state のセッションが一致しません。"
      })
    }

    const clientId = readEnvString(env.GOOGLE_CLIENT_ID)
    const clientSecret = readEnvString(env.GOOGLE_CLIENT_SECRET)

    const tokens = yield* Effect.tryPromise({
      try: () =>
        validateAuthorizationCode({
          code: input.code,
          codeVerifier: storedState.codeVerifier,
          redirectURI: storedState.redirectUri,
          options: { clientId, clientSecret },
          tokenEndpoint: GOOGLE_TOKEN_ENDPOINT
        }),
      catch: (err) =>
        new BadRequestError({
          message: `Google 認証コードの検証に失敗しました: ${err instanceof Error ? err.message : String(err)}`
        })
    })

    if (!tokens.accessToken) {
      return yield* new BadRequestError({
        message: "Google からアクセストークンを取得できませんでした。"
      })
    }

    const accessToken = tokens.accessToken
    const userInfo = yield* Effect.tryPromise({
      try: () => fetchGoogleUserInfo(accessToken),
      catch: (err) =>
        new InternalError({
          message: `Google ユーザー情報の取得に失敗しました: ${err instanceof Error ? err.message : String(err)}`
        })
    })

    const tokenExpiresAt = (
      tokens.accessTokenExpiresAt ?? new Date(Date.now() + 3500 * 1000)
    ).toISOString()

    const account = yield* dbUpsertGoogleAccount({
      googleSub: userInfo.sub,
      email: userInfo.email,
      displayName: userInfo.name ?? userInfo.email,
      accessToken,
      refreshToken: tokens.refreshToken ?? "",
      tokenExpiresAt,
      scope: (tokens.scopes ?? GOOGLE_OAUTH_SCOPES).join(" ")
    })

    const calendars = yield* Effect.tryPromise({
      try: () => fetchGoogleCalendarList(accessToken),
      catch: (err) =>
        new InternalError({
          message: `Google カレンダー一覧の取得に失敗しました: ${err instanceof Error ? err.message : String(err)}`
        })
    })

    yield* dbSyncGoogleCalendarsForAccount(account.id, calendars)

    return { email: account.email }
  })
