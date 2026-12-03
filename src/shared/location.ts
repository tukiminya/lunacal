import type { LocationType } from "./schemas.ts"

export type LocationServiceBrand = "google_meet" | "discord" | "slack" | null

export interface ResolvedLocation {
  readonly brand: LocationServiceBrand
  readonly label: string
  readonly href: string | null
}

export function parseHttpUrl(raw: string): URL | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export function detectUrlServiceBrand(rawUrl: string): LocationServiceBrand {
  const parsed = parseHttpUrl(rawUrl)
  if (!parsed) return null

  const host = parsed.hostname.toLowerCase()

  if (
    host === "discord.gg" ||
    host === "discord.com" ||
    host.endsWith(".discord.com") ||
    host === "discordapp.com" ||
    host.endsWith(".discordapp.com")
  ) {
    return "discord"
  }

  if (host === "slack.com" || host.endsWith(".slack.com") || host === "slack.link") {
    return "slack"
  }

  if (host === "meet.google.com") {
    return "google_meet"
  }

  return null
}

export function resolveLocationDisplay(
  locationType: LocationType,
  location: string
): ResolvedLocation | null {
  const trimmed = location.trim()

  if (locationType === "google_meet") {
    const parsed = parseHttpUrl(trimmed)
    return {
      brand: "google_meet",
      label: "Google Meet",
      href: parsed ? parsed.toString() : null
    }
  }

  if (locationType === "url") {
    const parsed = parseHttpUrl(trimmed)
    if (!parsed && !trimmed) return null

    const brand = detectUrlServiceBrand(trimmed)
    const label =
      brand === "discord"
        ? "Discord"
        : brand === "slack"
          ? "Slack"
          : brand === "google_meet"
            ? "Google Meet"
            : parsed
              ? parsed.hostname
              : trimmed

    return {
      brand,
      label,
      href: parsed ? parsed.toString() : null
    }
  }

  if (!trimmed) return null
  return {
    brand: null,
    label: trimmed,
    href: null
  }
}
