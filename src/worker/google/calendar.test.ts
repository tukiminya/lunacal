import { describe, expect, it } from "vitest"
import {
  createGoogleAuthUrlWithStore,
  createKvOAuthStateStore,
  GOOGLE_OAUTH_SCOPES,
  OAUTH_STATE_TTL_SECONDS,
  resolveGoogleRedirectUri
} from "./calendar.ts"

function createMockKv() {
  const data = new Map<string, { value: string; ttl?: number }>()
  const kv = {
    async get(key: string) {
      return data.get(key)?.value ?? null
    },
    async put(key: string, value: string, options?: { expirationTtl?: number }) {
      data.set(key, { value, ttl: options?.expirationTtl })
    },
    async delete(key: string) {
      data.delete(key)
    }
  } as unknown as KVNamespace
  return { kv, data }
}

describe("Google Calendar OAuth2 (@better-auth/core/oauth2 + KV state)", () => {
  it("resolves redirect URI from request origin or explicit override", () => {
    expect(resolveGoogleRedirectUri("http://localhost:5173/api/admin/google/auth-url", {})).toBe(
      "http://localhost:5173/api/admin/google/callback"
    )
    expect(
      resolveGoogleRedirectUri("http://localhost:5173/api/admin/google/auth-url", {
        GOOGLE_OAUTH_REDIRECT_URI: "https://cal.example.com/api/admin/google/callback"
      })
    ).toBe("https://cal.example.com/api/admin/google/callback")
  })

  it("creates PKCE Google authorization URL and stores single-use state in KV", async () => {
    const { kv, data } = createMockKv()
    const store = createKvOAuthStateStore(kv)

    const { url, state } = await createGoogleAuthUrlWithStore({
      env: {
        GOOGLE_CLIENT_ID: "google-client-id-123",
        GOOGLE_CLIENT_SECRET: "google-client-secret-456"
      },
      requestUrl: "https://cal.example.com/api/admin/google/auth-url",
      adminEmail: "owner@example.com",
      store
    })

    const parsed = new URL(url)
    expect(parsed.origin + parsed.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth")
    expect(parsed.searchParams.get("client_id")).toBe("google-client-id-123")
    expect(parsed.searchParams.get("redirect_uri")).toBe(
      "https://cal.example.com/api/admin/google/callback"
    )
    expect(parsed.searchParams.get("state")).toBe(state)
    expect(parsed.searchParams.get("code_challenge_method")).toBe("S256")
    expect(parsed.searchParams.get("code_challenge")).toBeTruthy()
    expect(parsed.searchParams.get("access_type")).toBe("offline")
    expect(parsed.searchParams.get("prompt")).toBe("consent select_account")
    for (const scope of GOOGLE_OAUTH_SCOPES) {
      expect(parsed.searchParams.get("scope")).toContain(scope)
    }

    // Stored in KV with TTL
    const kvEntry = data.get(`oauth:google:state:${state}`)
    expect(kvEntry).toBeDefined()
    expect(kvEntry?.ttl).toBe(OAUTH_STATE_TTL_SECONDS)

    // Consuming state returns payload once and prevents replay
    const consumed = await store.consume(state)
    expect(consumed?.adminEmail).toBe("owner@example.com")
    expect(consumed?.codeVerifier).toBeTruthy()
    expect(consumed?.redirectUri).toBe("https://cal.example.com/api/admin/google/callback")

    const replay = await store.consume(state)
    expect(replay).toBeNull()
  })
})
