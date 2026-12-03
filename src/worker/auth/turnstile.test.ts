import { Effect, Exit } from "effect"
import { describe, expect, it, vi } from "vitest"
import {
  getPublicTurnstileSiteKey,
  TURNSTILE_SITEVERIFY_URL,
  verifyTurnstileToken
} from "./turnstile.ts"

describe("getPublicTurnstileSiteKey", () => {
  it("returns null in local dev mode even when site key is configured", () => {
    expect(
      getPublicTurnstileSiteKey({ TURNSTILE_SITE_KEY: "0x4AAAAAAA_test" }, true)
    ).toBeNull()
  })

  it("returns trimmed site key in production when configured", () => {
    expect(
      getPublicTurnstileSiteKey({ TURNSTILE_SITE_KEY: "  0x4AAAAAAA_prod  " }, false)
    ).toBe("0x4AAAAAAA_prod")
  })

  it("returns null in production when site key is empty", () => {
    expect(getPublicTurnstileSiteKey({ TURNSTILE_SITE_KEY: "   " }, false)).toBeNull()
  })
})

describe("verifyTurnstileToken", () => {
  it("bypasses verification in local dev mode without token or fetch call", async () => {
    const fetchMock = vi.fn<typeof fetch>()
    const exit = await Effect.runPromiseExit(
      verifyTurnstileToken({
        env: {},
        token: undefined,
        isDev: true,
        fetchImpl: fetchMock
      })
    )

    expect(Exit.isSuccess(exit)).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("fails closed in production when Turnstile keys are missing", async () => {
    const fetchMock = vi.fn<typeof fetch>()
    const exit = await Effect.runPromiseExit(
      verifyTurnstileToken({
        env: { TURNSTILE_SITE_KEY: "site-key" },
        token: "some-token",
        isDev: false,
        fetchImpl: fetchMock
      })
    )

    expect(Exit.isFailure(exit)).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("fails in production when token is missing or blank", async () => {
    const fetchMock = vi.fn<typeof fetch>()
    const exit = await Effect.runPromiseExit(
      verifyTurnstileToken({
        env: {
          TURNSTILE_SITE_KEY: "site-key",
          TURNSTILE_SECRET_KEY: "secret-key"
        },
        token: "   ",
        isDev: false,
        fetchImpl: fetchMock
      })
    )

    expect(Exit.isFailure(exit)).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("verifies token against Cloudflare siteverify API in production", async () => {
    let capturedUrl = ""
    let capturedBody = ""

    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      capturedUrl = String(input)
      capturedBody = String(init?.body ?? "")
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { "content-type": "application/json" }
      })
    })

    const exit = await Effect.runPromiseExit(
      verifyTurnstileToken({
        env: {
          TURNSTILE_SITE_KEY: "site-key",
          TURNSTILE_SECRET_KEY: "secret-key"
        },
        token: "valid-token",
        remoteIp: "203.0.113.10",
        isDev: false,
        fetchImpl: fetchMock
      })
    )

    expect(Exit.isSuccess(exit)).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(capturedUrl).toBe(TURNSTILE_SITEVERIFY_URL)

    const params = new URLSearchParams(capturedBody)
    expect(params.get("secret")).toBe("secret-key")
    expect(params.get("response")).toBe("valid-token")
    expect(params.get("remoteip")).toBe("203.0.113.10")
    expect(params.get("idempotency_key")).toBeTruthy()
  })

  it("fails when Cloudflare siteverify rejects the token", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      new Response(
        JSON.stringify({ success: false, "error-codes": ["invalid-input-response"] }),
        {
          status: 200,
          headers: { "content-type": "application/json" }
        }
      )
    )

    const exit = await Effect.runPromiseExit(
      verifyTurnstileToken({
        env: {
          TURNSTILE_SITE_KEY: "site-key",
          TURNSTILE_SECRET_KEY: "secret-key"
        },
        token: "bad-token",
        isDev: false,
        fetchImpl: fetchMock
      })
    )

    expect(Exit.isFailure(exit)).toBe(true)
  })

  it("fails gracefully when siteverify returns HTTP error or throws", async () => {
    const httpErrorFetch = vi.fn<typeof fetch>(
      async () => new Response("upstream error", { status: 502 })
    )
    const exitHttp = await Effect.runPromiseExit(
      verifyTurnstileToken({
        env: {
          TURNSTILE_SITE_KEY: "site-key",
          TURNSTILE_SECRET_KEY: "secret-key"
        },
        token: "valid-token",
        isDev: false,
        fetchImpl: httpErrorFetch
      })
    )
    expect(Exit.isFailure(exitHttp)).toBe(true)

    const networkErrorFetch = vi.fn<typeof fetch>(async () => {
      throw new Error("network down")
    })
    const exitNetwork = await Effect.runPromiseExit(
      verifyTurnstileToken({
        env: {
          TURNSTILE_SITE_KEY: "site-key",
          TURNSTILE_SECRET_KEY: "secret-key"
        },
        token: "valid-token",
        isDev: false,
        fetchImpl: networkErrorFetch
      })
    )
    expect(Exit.isFailure(exitNetwork)).toBe(true)
  })
})
