import { describe, expect, it } from "vitest"
import { detectUrlServiceBrand, parseHttpUrl, resolveLocationDisplay } from "./location.ts"

describe("parseHttpUrl", () => {
  it("accepts http and https URLs", () => {
    expect(parseHttpUrl("https://discord.gg/abc123")?.href).toBe("https://discord.gg/abc123")
    expect(parseHttpUrl("http://localhost:3000/room")?.href).toBe("http://localhost:3000/room")
  })

  it("rejects non-http protocols and invalid strings", () => {
    expect(parseHttpUrl("javascript:alert(1)")).toBeNull()
    expect(parseHttpUrl("data:text/html,hi")).toBeNull()
    expect(parseHttpUrl("not a url")).toBeNull()
    expect(parseHttpUrl("")).toBeNull()
  })
})

describe("detectUrlServiceBrand", () => {
  it("detects Discord URLs", () => {
    expect(detectUrlServiceBrand("https://discord.gg/lunacal")).toBe("discord")
    expect(detectUrlServiceBrand("https://discord.com/channels/123/456")).toBe("discord")
    expect(detectUrlServiceBrand("https://ptb.discord.com/channels/123/456")).toBe("discord")
    expect(detectUrlServiceBrand("https://discordapp.com/invite/abc")).toBe("discord")
  })

  it("detects Slack URLs", () => {
    expect(detectUrlServiceBrand("https://app.slack.com/huddle/T123/C456")).toBe("slack")
    expect(detectUrlServiceBrand("https://myteam.slack.com/archives/C123")).toBe("slack")
    expect(detectUrlServiceBrand("https://slack.com/intl/ja-jp")).toBe("slack")
  })

  it("detects Google Meet URLs", () => {
    expect(detectUrlServiceBrand("https://meet.google.com/abc-defg-hij")).toBe("google_meet")
  })

  it("returns null for other hosts or spoofed hostnames", () => {
    expect(detectUrlServiceBrand("https://zoom.us/j/123456")).toBeNull()
    expect(detectUrlServiceBrand("https://notdiscord.com/room")).toBeNull()
    expect(detectUrlServiceBrand("https://evil-slack.com/room")).toBeNull()
  })
})

describe("resolveLocationDisplay", () => {
  it("resolves google_meet with and without generated URL", () => {
    expect(resolveLocationDisplay("google_meet", "")).toEqual({
      brand: "google_meet",
      label: "Google Meet",
      href: null
    })
    expect(resolveLocationDisplay("google_meet", "https://meet.google.com/abc-defg-hij")).toEqual({
      brand: "google_meet",
      label: "Google Meet",
      href: "https://meet.google.com/abc-defg-hij"
    })
  })

  it("resolves Discord, Slack, and generic URLs", () => {
    expect(resolveLocationDisplay("url", "https://discord.gg/lunacal")).toEqual({
      brand: "discord",
      label: "Discord",
      href: "https://discord.gg/lunacal"
    })
    expect(resolveLocationDisplay("url", "https://app.slack.com/huddle/T1/C2")).toEqual({
      brand: "slack",
      label: "Slack",
      href: "https://app.slack.com/huddle/T1/C2"
    })
    expect(resolveLocationDisplay("url", "https://zoom.us/j/999")).toEqual({
      brand: null,
      label: "zoom.us",
      href: "https://zoom.us/j/999"
    })
  })

  it("resolves plain_text without links or brand icons", () => {
    expect(resolveLocationDisplay("plain_text", "渋谷カフェ")).toEqual({
      brand: null,
      label: "渋谷カフェ",
      href: null
    })
    expect(resolveLocationDisplay("plain_text", "   ")).toBeNull()
  })
})
