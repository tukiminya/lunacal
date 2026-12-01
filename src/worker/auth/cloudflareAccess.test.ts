import { Effect } from "effect"
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTVerifyGetKey } from "jose"
import { beforeAll, describe, expect, it } from "vitest"
import { verifyCloudflareAccess } from "./cloudflareAccess.ts"

const TEAM_DOMAIN = "example-team.cloudflareaccess.com"
const AUD = "test-aud-tag-12345"

let privateKey: CryptoKey
let jwks: JWTVerifyGetKey

beforeAll(async () => {
  const pair = await generateKeyPair("RS256")
  privateKey = pair.privateKey
  const publicJwk = await exportJWK(pair.publicKey)
  publicJwk.kid = "test-kid-1"
  publicJwk.alg = "RS256"
  publicJwk.use = "sig"
  jwks = createLocalJWKSet({ keys: [publicJwk] })
})

async function signAccessJwt(options: {
  email?: string
  sub?: string
  aud?: string
  iss?: string
  exp?: string
}) {
  const payload: Record<string, unknown> = {}
  if (options.email !== undefined) payload.email = options.email
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "RS256", kid: "test-kid-1" })
    .setSubject(options.sub ?? "user-sub-1")
    .setAudience(options.aud ?? AUD)
    .setIssuer(options.iss ?? `https://${TEAM_DOMAIN}`)
    .setIssuedAt()
    .setExpirationTime(options.exp ?? "10m")
    .sign(privateKey)
}

describe("Cloudflare Access JWT verification", () => {
  it("accepts a valid Cf-Access-Jwt-Assertion header", async () => {
    const token = await signAccessJwt({ email: "admin@example.com" })
    const result = await Effect.runPromise(
      verifyCloudflareAccess({
        env: {
          CF_ACCESS_TEAM_DOMAIN: TEAM_DOMAIN,
          CF_ACCESS_AUD: AUD
        },
        headers: {
          "cf-access-jwt-assertion": token
        },
        jwksOverride: jwks
      })
    )
    expect(result).toEqual({
      email: "admin@example.com",
      sub: "user-sub-1",
      authMode: "cloudflare-access"
    })
  })

  it("falls back to CF_Authorization cookie", async () => {
    const token = await signAccessJwt({ email: "cookie-admin@example.com" })
    const result = await Effect.runPromise(
      verifyCloudflareAccess({
        env: {
          CF_ACCESS_TEAM_DOMAIN: TEAM_DOMAIN,
          CF_ACCESS_AUD: AUD
        },
        headers: {
          cookie: `other=1; CF_Authorization=${token}; theme=light`
        },
        jwksOverride: jwks
      })
    )
    expect(result.email).toBe("cookie-admin@example.com")
    expect(result.authMode).toBe("cloudflare-access")
  })

  it("rejects missing JWT with UnauthorizedError and loginUrl", async () => {
    const err = await Effect.runPromise(
      Effect.flip(
        verifyCloudflareAccess({
          env: {
            CF_ACCESS_TEAM_DOMAIN: TEAM_DOMAIN,
            CF_ACCESS_AUD: AUD
          },
          headers: {},
          jwksOverride: jwks
        })
      )
    )
    expect(err._tag).toBe("UnauthorizedError")
    if (err._tag === "UnauthorizedError") {
      expect(err.loginUrl).toBe(`https://${TEAM_DOMAIN}`)
    }
  })

  it("rejects wrong audience JWT", async () => {
    const token = await signAccessJwt({ email: "admin@example.com", aud: "wrong-aud" })
    const err = await Effect.runPromise(
      Effect.flip(
        verifyCloudflareAccess({
          env: {
            CF_ACCESS_TEAM_DOMAIN: TEAM_DOMAIN,
            CF_ACCESS_AUD: AUD
          },
          headers: { "cf-access-jwt-assertion": token },
          jwksOverride: jwks
        })
      )
    )
    expect(err._tag).toBe("UnauthorizedError")
  })

  it("enforces CF_ACCESS_ALLOWED_EMAILS allowlist", async () => {
    const token = await signAccessJwt({ email: "intruder@example.com" })
    const err = await Effect.runPromise(
      Effect.flip(
        verifyCloudflareAccess({
          env: {
            CF_ACCESS_TEAM_DOMAIN: TEAM_DOMAIN,
            CF_ACCESS_AUD: AUD,
            CF_ACCESS_ALLOWED_EMAILS: "owner@example.com, team@example.com"
          },
          headers: { "cf-access-jwt-assertion": token },
          jwksOverride: jwks
        })
      )
    )
    expect(err._tag).toBe("ForbiddenError")
  })

  it("supports automatic dev bypass when Vite isDev is true and Access is unconfigured", async () => {
    const result = await Effect.runPromise(
      verifyCloudflareAccess({
        env: {
          DEV_ADMIN_EMAIL: "dev@lunacal.local"
        },
        headers: {},
        isDev: true
      })
    )
    expect(result).toEqual({
      email: "dev@lunacal.local",
      sub: "dev-local-admin",
      authMode: "dev-bypass"
    })
  })

  it("fails closed in production (isDev=false) when Cloudflare Access is unconfigured", async () => {
    const err = await Effect.runPromise(
      Effect.flip(
        verifyCloudflareAccess({
          env: {},
          headers: {},
          isDev: false
        })
      )
    )
    expect(err._tag).toBe("UnauthorizedError")
  })
})
