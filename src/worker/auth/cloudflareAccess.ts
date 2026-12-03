import { Effect, Layer } from "effect"
import { HttpServerRequest } from "effect/http"
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose"
import { AdminIdentity, CloudflareAccessMiddleware } from "../../shared/api.ts"
import { ForbiddenError, UnauthorizedError } from "../../shared/errors.ts"
import type { AdminSession } from "../../shared/schemas.ts"
import { isViteDevelopment, readEnvString, WorkerEnv } from "../env.ts"

const jwksCache = new Map<string, JWTVerifyGetKey>()

function normalizeTeamDomain(domain: string): string {
  return domain.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "")
}

function getJwks(teamDomain: string): JWTVerifyGetKey {
  let jwks = jwksCache.get(teamDomain)
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`https://${teamDomain}/cdn-cgi/access/certs`))
    jwksCache.set(teamDomain, jwks)
  }
  return jwks
}

function extractCookieValue(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null
  const parts = cookieHeader.split(";")
  for (const part of parts) {
    const trimmed = part.trim()
    if (trimmed.startsWith(`${name}=`)) {
      const value = trimmed.slice(name.length + 1).trim()
      if (value) return decodeURIComponent(value)
    }
  }
  return null
}

export function extractAccessJwt(headers: {
  readonly "cf-access-jwt-assertion"?: string | undefined
  readonly cookie?: string | undefined
}): string | null {
  const assertion = headers["cf-access-jwt-assertion"]?.trim()
  if (assertion) return assertion
  return extractCookieValue(headers.cookie, "CF_Authorization")
}

export interface VerifyAccessOptions {
  readonly env: {
    readonly CF_ACCESS_TEAM_DOMAIN?: string
    readonly CF_ACCESS_AUD?: string
    readonly CF_ACCESS_ALLOWED_EMAILS?: string
    readonly DEV_ADMIN_EMAIL?: string
  }
  readonly headers: {
    readonly "cf-access-jwt-assertion"?: string | undefined
    readonly cookie?: string | undefined
  }
  readonly isDev?: boolean
  readonly jwksOverride?: JWTVerifyGetKey
}

export const verifyCloudflareAccess = (
  options: VerifyAccessOptions
): Effect.Effect<AdminSession, UnauthorizedError | ForbiddenError> =>
  Effect.gen(function* () {
    const { env, headers } = options
    const isDev = options.isDev ?? isViteDevelopment()
    const teamDomainRaw = readEnvString(env.CF_ACCESS_TEAM_DOMAIN)
    const aud = readEnvString(env.CF_ACCESS_AUD)

    if (teamDomainRaw && aud) {
      const teamDomain = normalizeTeamDomain(teamDomainRaw)
      const loginUrl = `https://${teamDomain}`
      const token = extractAccessJwt(headers)

      if (!token) {
        return yield* new UnauthorizedError({
          message: "Cloudflare Access によるログインが必要です。",
          loginUrl
        })
      }

      const jwks = options.jwksOverride ?? getJwks(teamDomain)
      const verified = yield* Effect.tryPromise({
        try: () =>
          jwtVerify(token, jwks, {
            audience: aud,
            issuer: `https://${teamDomain}`
          }),
        catch: () =>
          new UnauthorizedError({
            message: "Cloudflare Access トークンの検証に失敗しました。再ログインしてください。",
            loginUrl
          })
      })

      const emailClaim = verified.payload.email
      const subClaim = verified.payload.sub
      const email = typeof emailClaim === "string" ? emailClaim.trim() : ""
      const sub = typeof subClaim === "string" ? subClaim.trim() : ""

      if (!email) {
        return yield* new UnauthorizedError({
          message: "Cloudflare Access トークンにメールアドレスが含まれていません。",
          loginUrl
        })
      }

      const allowedRaw = readEnvString(env.CF_ACCESS_ALLOWED_EMAILS)
      if (allowedRaw) {
        const allowedSet = new Set(
          allowedRaw
            .split(",")
            .map((e) => e.trim().toLowerCase())
            .filter(Boolean)
        )
        if (allowedSet.size > 0 && !allowedSet.has(email.toLowerCase())) {
          return yield* new ForbiddenError({
            message: `アカウント (${email}) には管理者権限がありません。`
          })
        }
      }

      return {
        email,
        sub: sub || email,
        authMode: "cloudflare-access" as const
      }
    }

    if (isDev) {
      const email = readEnvString(env.DEV_ADMIN_EMAIL) || "admin@lunacal.local"
      return {
        email,
        sub: "dev-local-admin",
        authMode: "dev-bypass" as const
      }
    }

    return yield* new UnauthorizedError({
      message:
        "Cloudflare Access が未設定です。CF_ACCESS_TEAM_DOMAIN と CF_ACCESS_AUD を設定してください。",
      loginUrl: null
    })
  })

export const CloudflareAccessMiddlewareLive = Layer.effect(
  CloudflareAccessMiddleware,
  Effect.gen(function* () {
    const workerEnv = yield* WorkerEnv
    return (httpEffect) =>
      Effect.gen(function* () {
        const req = yield* HttpServerRequest.HttpServerRequest
        const session = yield* verifyCloudflareAccess({
          env: workerEnv.get(),
          headers: {
            "cf-access-jwt-assertion": req.headers["cf-access-jwt-assertion"],
            cookie: req.headers["cookie"]
          }
        })
        return yield* httpEffect.pipe(Effect.provideService(AdminIdentity, session))
      })
  })
)
