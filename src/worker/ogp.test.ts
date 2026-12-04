import { describe, expect, it, vi } from "vitest"
import {
  applyOgpToHtml,
  buildBookingConfirmationOgp,
  buildEventTypeOgp,
  buildHomeOgp,
  escapeHtml,
  normalizeOgpText
} from "../shared/ogp.ts"
import { handleOgpPageRequest, matchOgpRoute } from "./ogp.ts"

const SAMPLE_INDEX_HTML = `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>LunaCal — Scheduling</title>
    <meta name="description" content="空き時間を確認してオンラインで日程調整できる予約ページ。" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="LunaCal" />
    <meta property="og:title" content="LunaCal — Scheduling" />
    <meta property="og:description" content="old" />
    <meta property="og:image" content="/ogp.png" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="old" />
    <script type="module" src="/assets/index.js"></script>
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>`

function createMockD1(options?: {
  readonly host?: { readonly name: string; readonly bio: string }
  readonly eventTypes?: Record<
    string,
    {
      readonly id: string
      readonly slug: string
      readonly title: string
      readonly description: string
      readonly duration_minutes: number
      readonly duration_options?: string | null
      readonly location_type: "google_meet" | "url" | "plain_text"
      readonly location: string
      readonly requires_approval: number
      readonly is_active: number
    }
  >
  readonly throwError?: boolean
}) {
  const prepareSpy = vi.fn((sql: string) => {
    let bound: unknown[] = []
    const stmt = {
      bind: (...args: unknown[]) => {
        bound = args
        return stmt
      },
      all: async () => {
        if (options?.throwError) {
          throw new Error("D1 unavailable")
        }
        if (sql.includes("FROM host_settings")) {
          return {
            results: [
              {
                id: 1,
                name: options?.host?.name ?? "Tukimi",
                bio: options?.host?.bio ?? "Webエンジニア。気軽にご予約ください。",
                timezone: "Asia/Tokyo",
                avatar_data_url: "",
                updated_at: "2026-12-04T00:00:00.000Z"
              }
            ],
            success: true,
            meta: {}
          }
        }
        if (sql.includes("FROM event_types")) {
          const slug = String(bound[0] ?? "")
          const row = options?.eventTypes?.[slug]
          if (!row || row.is_active !== 1) {
            return { results: [], success: true, meta: {} }
          }
          return {
            results: [
              {
                ...row,
                slot_interval_minutes: 30,
                buffer_before_minutes: 0,
                buffer_after_minutes: 0,
                min_notice_minutes: 60,
                max_days_ahead: 60,
                availability_schedule_id: "sched_default",
                sort_order: 0,
                created_at: "2026-12-04T00:00:00.000Z",
                updated_at: "2026-12-04T00:00:00.000Z"
              }
            ],
            success: true,
            meta: {}
          }
        }
        return { results: [], success: true, meta: {} }
      }
    }
    return stmt
  })

  return {
    db: { prepare: prepareSpy } as unknown as D1Database,
    prepareSpy
  }
}

function createMockAssets(html = SAMPLE_INDEX_HTML) {
  const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
    const req = input instanceof Request ? input : new Request(input)
    const url = new URL(req.url)
    if (url.pathname === "/ogp.png") {
      return new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { "content-type": "image/png" }
      })
    }
    return new Response(html, {
      status: 200,
      headers: {
        "content-type": "text/html; charset=utf-8",
        etag: '"abc123"'
      }
    })
  })

  return {
    assets: { fetch: fetchSpy } as unknown as Fetcher,
    fetchSpy
  }
}

describe("OGP metadata builders & HTML rewriting", () => {
  it("normalizes whitespace and truncates long descriptions safely", () => {
    expect(normalizeOgpText("  hello\n\tworld  ")).toBe("hello world")
    const longText = "あ".repeat(170)
    const truncated = normalizeOgpText(longText, 160)
    expect(Array.from(truncated).length).toBe(160)
    expect(truncated.endsWith("…")).toBe(true)

    const emojiText = "🌙".repeat(12)
    expect(normalizeOgpText(emojiText, 6)).toBe("🌙🌙🌙🌙🌙…")
  })

  it("escapes HTML special characters", () => {
    expect(escapeHtml(`<script>"a" & 'b'</script>`)).toBe(
      "&lt;script&gt;&quot;a&quot; &amp; &#39;b&#39;&lt;/script&gt;"
    )
  })

  it("builds home OGP metadata with host bio or fallback description", () => {
    const withBio = buildHomeOgp("https://cal.tuki.dev", {
      name: "Tukimi",
      bio: "気軽にご相談ください。\nオンライン対応です。"
    })
    expect(withBio.title).toBe("Tukimi — LunaCal")
    expect(withBio.description).toBe("気軽にご相談ください。 オンライン対応です。")
    expect(withBio.url).toBe("https://cal.tuki.dev/")
    expect(withBio.imageUrl).toBe("https://cal.tuki.dev/ogp.png")

    const withoutBio = buildHomeOgp("https://cal.tuki.dev", { name: "Tukimi", bio: "   " })
    expect(withoutBio.description).toBe(
      "Tukimi の予約ページ。空き時間を確認してオンラインで日程調整できます。"
    )
  })

  it("builds event type OGP metadata with duration, approval, and safe location label", () => {
    const meta = buildEventTypeOgp(
      "https://cal.tuki.dev",
      { name: "Tukimi" },
      {
        slug: "coffee-chat",
        title: "カジュアル面談",
        description: "開発やキャリアについて話しましょう。",
        durationMinutes: 30,
        durationOptions: [30, 60],
        requiresApproval: true,
        locationType: "url",
        location: "https://discord.gg/secret-invite-code"
      }
    )

    expect(meta.title).toBe("カジュアル面談 | Tukimi — LunaCal")
    expect(meta.url).toBe("https://cal.tuki.dev/book/coffee-chat")
    expect(meta.description).toBe(
      "30 / 60分 / 承認制 / Discord — 開発やキャリアについて話しましょう。"
    )
    expect(meta.description).not.toContain("secret-invite-code")
  })

  it("replaces existing OGP tags without duplicates and escapes XSS / $& sequences", () => {
    const meta = buildHomeOgp("https://cal.tuki.dev", {
      name: `Foo "$&" <Bar>`,
      bio: `Bio with $1 and </head><script>alert(1)</script>`
    })

    const rewritten = applyOgpToHtml(SAMPLE_INDEX_HTML, meta)

    expect(rewritten.match(/property="og:title"/g)?.length).toBe(1)
    expect(rewritten.match(/property="og:description"/g)?.length).toBe(1)
    expect(rewritten.match(/name="twitter:title"/g)?.length).toBe(1)
    expect(rewritten.match(/name="description"/g)?.length).toBe(1)
    expect(rewritten).toContain(`<meta charset="UTF-8" />`)
    expect(rewritten).toContain(`<script type="module" src="/assets/index.js"></script>`)
    expect(rewritten).toContain(
      `<title>Foo &quot;$&amp;&quot; &lt;Bar&gt; — LunaCal</title>`
    )
    expect(rewritten).toContain(
      `content="Bio with $1 and &lt;/head&gt;&lt;script&gt;alert(1)&lt;/script&gt;"`
    )
    expect(rewritten).not.toContain("<script>alert(1)</script>")
  })

  it("sets noindex on booking confirmation metadata", () => {
    const meta = buildBookingConfirmationOgp("https://cal.tuki.dev", "/bookings/uid_123")
    expect(meta.robots).toBe("noindex, nofollow")
    const rewritten = applyOgpToHtml(SAMPLE_INDEX_HTML, meta)
    expect(rewritten).toContain(`<meta name="robots" content="noindex, nofollow" />`)
  })
})

describe("matchOgpRoute", () => {
  it("matches public OGP routes and ignores other paths", () => {
    expect(matchOgpRoute("/")).toEqual({ kind: "home" })
    expect(matchOgpRoute("/book/30min")).toEqual({ kind: "book", slug: "30min" })
    expect(matchOgpRoute("/book/30min/")).toEqual({ kind: "book", slug: "30min" })
    expect(matchOgpRoute("/book/%E9%9D%A2%E8%AB%87")).toEqual({ kind: "book", slug: "面談" })
    expect(matchOgpRoute("/book/%E0%A4%A")).toEqual({ kind: "book-invalid" })
    expect(matchOgpRoute("/bookings/bk_123")).toEqual({ kind: "booking-confirmation" })
    expect(matchOgpRoute("/admin")).toBeNull()
    expect(matchOgpRoute("/ogp.png")).toBeNull()
    expect(matchOgpRoute("/book/a/b")).toBeNull()
  })
})

describe("handleOgpPageRequest", () => {
  it("injects host OGP metadata on GET /", async () => {
    const { db } = createMockD1({
      host: { name: "Tukimi", bio: "テストプロフィール" }
    })
    const { assets } = createMockAssets()
    const env = { DB: db, ASSETS: assets } as unknown as Env

    const response = await handleOgpPageRequest(
      new Request("https://cal.tuki.dev/", { headers: { accept: "*/*" } }),
      env
    )

    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8")
    expect(response.headers.get("etag")).toBeNull()

    const html = await response.text()
    expect(html).toContain(`<title>Tukimi — LunaCal</title>`)
    expect(html).toContain(`<meta property="og:url" content="https://cal.tuki.dev/" />`)
    expect(html).toContain(`<meta property="og:image" content="https://cal.tuki.dev/ogp.png" />`)
    expect(html).toContain(`<meta property="og:description" content="テストプロフィール" />`)
  })

  it("injects event type OGP metadata on GET /book/:slug even for crawlers sending Accept: */*", async () => {
    const { db } = createMockD1({
      host: { name: "Tukimi", bio: "プロフィール" },
      eventTypes: {
        "30min": {
          id: "evt_1",
          slug: "30min",
          title: "30分ミーティング",
          description: "オンラインでの打ち合わせです。",
          duration_minutes: 30,
          duration_options: "[]",
          location_type: "google_meet",
          location: "",
          requires_approval: 0,
          is_active: 1
        }
      }
    })
    const { assets, fetchSpy } = createMockAssets()
    const env = { DB: db, ASSETS: assets } as unknown as Env

    const response = await handleOgpPageRequest(
      new Request("https://cal.tuki.dev/book/30min", {
        headers: { "user-agent": "Twitterbot/1.0", accept: "*/*" }
      }),
      env
    )

    expect(response.status).toBe(200)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const fetchedReq = fetchSpy.mock.calls[0]![0] as Request
    expect(new URL(fetchedReq.url).pathname).toBe("/")
    expect(fetchedReq.headers.get("accept")).toContain("text/html")

    const html = await response.text()
    expect(html).toContain(`<title>30分ミーティング | Tukimi — LunaCal</title>`)
    expect(html).toContain(`<meta property="og:url" content="https://cal.tuki.dev/book/30min" />`)
    expect(html).toContain(
      `<meta property="og:description" content="30分 / Google Meet — オンラインでの打ち合わせです。" />`
    )
    expect(html).not.toContain(`name="robots"`)
  })

  it("injects noindex metadata for missing or inactive event type slug", async () => {
    const { db } = createMockD1({ eventTypes: {} })
    const { assets } = createMockAssets()
    const env = { DB: db, ASSETS: assets } as unknown as Env

    const response = await handleOgpPageRequest(
      new Request("https://cal.tuki.dev/book/unknown"),
      env
    )
    const html = await response.text()
    expect(html).toContain(`<title>予約メニューが見つかりません — LunaCal</title>`)
    expect(html).toContain(`<meta name="robots" content="noindex, nofollow" />`)
  })

  it("does not query D1 or leak booking details on /bookings/:uid", async () => {
    const { db, prepareSpy } = createMockD1()
    const { assets } = createMockAssets()
    const env = { DB: db, ASSETS: assets } as unknown as Env

    const response = await handleOgpPageRequest(
      new Request("https://cal.tuki.dev/bookings/bk_private_123"),
      env
    )
    expect(prepareSpy).not.toHaveBeenCalled()
    const html = await response.text()
    expect(html).toContain(`<title>予約確認 — LunaCal</title>`)
    expect(html).toContain(`<meta name="robots" content="noindex, nofollow" />`)
  })

  it("supports HEAD requests without body", async () => {
    const { db } = createMockD1()
    const { assets } = createMockAssets()
    const env = { DB: db, ASSETS: assets } as unknown as Env

    const response = await handleOgpPageRequest(
      new Request("https://cal.tuki.dev/", { method: "HEAD" }),
      env
    )
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8")
    expect(await response.text()).toBe("")
  })

  it("falls back gracefully to default OGP if D1 throws", async () => {
    const { db } = createMockD1({ throwError: true })
    const { assets } = createMockAssets()
    const env = { DB: db, ASSETS: assets } as unknown as Env

    const response = await handleOgpPageRequest(new Request("https://cal.tuki.dev/"), env)
    expect(response.status).toBe(200)
    const html = await response.text()
    expect(html).toContain(`<title>LunaCal — Scheduling</title>`)
    expect(html).toContain(`<meta property="og:image" content="https://cal.tuki.dev/ogp.png" />`)
  })

  it("passes non-matching paths directly to ASSETS", async () => {
    const { db, prepareSpy } = createMockD1()
    const { assets, fetchSpy } = createMockAssets()
    const env = { DB: db, ASSETS: assets } as unknown as Env

    const response = await handleOgpPageRequest(new Request("https://cal.tuki.dev/ogp.png"), env)
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("image/png")
    expect(prepareSpy).not.toHaveBeenCalled()
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })
})
