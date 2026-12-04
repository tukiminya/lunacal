import { formatDurationBadge } from "./duration.ts"
import { resolveLocationDisplay } from "./location.ts"
import type { EventType, HostSettings } from "./schemas.ts"

export const OGP_SITE_NAME = "LunaCal"
export const OGP_DEFAULT_TITLE = "LunaCal — Scheduling"
export const OGP_DEFAULT_DESCRIPTION =
  "空き時間を確認してオンラインで日程調整できる予約ページ。"
export const OGP_IMAGE_PATH = "/ogp.png"
export const OGP_IMAGE_WIDTH = 1200
export const OGP_IMAGE_HEIGHT = 630
export const OGP_IMAGE_TYPE = "image/png"
export const OGP_LOCALE = "ja_JP"
export const OGP_BOOKING_CONFIRMATION_TITLE = `予約確認 — ${OGP_SITE_NAME}`
export const OGP_NOT_FOUND_EVENT_TITLE = `予約メニューが見つかりません — ${OGP_SITE_NAME}`

const MAX_DESCRIPTION_LENGTH = 160

export interface OgpMetadata {
  readonly title: string
  readonly description: string
  readonly url: string
  readonly imageUrl: string
  readonly imageAlt: string
  readonly siteName: string
  readonly type: "website"
  readonly locale: string
  readonly robots?: string
}

export function normalizeOgpText(value: string, maxLength = MAX_DESCRIPTION_LENGTH): string {
  const collapsed = value.replace(/\s+/g, " ").trim()
  if (!collapsed) return ""
  const chars = Array.from(collapsed)
  if (chars.length <= maxLength) {
    return collapsed
  }
  return `${chars.slice(0, Math.max(1, maxLength - 1)).join("").trimEnd()}…`
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

export function formatHomeTitle(hostName: string): string {
  const trimmed = hostName.trim()
  return trimmed ? `${trimmed} — ${OGP_SITE_NAME}` : OGP_DEFAULT_TITLE
}

export function formatEventTypeTitle(eventTitle: string, hostName: string): string {
  const trimmedEvent = eventTitle.trim()
  const trimmedHost = hostName.trim()
  if (trimmedEvent && trimmedHost) {
    return `${trimmedEvent} | ${trimmedHost} — ${OGP_SITE_NAME}`
  }
  if (trimmedEvent) {
    return `${trimmedEvent} — ${OGP_SITE_NAME}`
  }
  return formatHomeTitle(hostName)
}

export function buildDefaultOgp(origin: string, pathname = "/"): OgpMetadata {
  const normalizedPath = pathname.startsWith("/") ? pathname : `/${pathname}`
  return {
    title: OGP_DEFAULT_TITLE,
    description: OGP_DEFAULT_DESCRIPTION,
    url: `${origin}${normalizedPath}`,
    imageUrl: `${origin}${OGP_IMAGE_PATH}`,
    imageAlt: OGP_SITE_NAME,
    siteName: OGP_SITE_NAME,
    type: "website",
    locale: OGP_LOCALE
  }
}

export function buildHomeOgp(
  origin: string,
  host: Pick<HostSettings, "name" | "bio">
): OgpMetadata {
  const hostName = host.name.trim()
  const title = formatHomeTitle(hostName)
  const bio = normalizeOgpText(host.bio)
  const description =
    bio ||
    (hostName
      ? `${hostName} の予約ページ。空き時間を確認してオンラインで日程調整できます。`
      : OGP_DEFAULT_DESCRIPTION)

  return {
    title,
    description,
    url: `${origin}/`,
    imageUrl: `${origin}${OGP_IMAGE_PATH}`,
    imageAlt: title,
    siteName: OGP_SITE_NAME,
    type: "website",
    locale: OGP_LOCALE
  }
}

export function buildEventTypeOgp(
  origin: string,
  host: Pick<HostSettings, "name">,
  eventType: Pick<
    EventType,
    | "slug"
    | "title"
    | "description"
    | "durationMinutes"
    | "durationOptions"
    | "requiresApproval"
    | "locationType"
    | "location"
  >
): OgpMetadata {
  const hostName = host.name.trim()
  const eventTitle = eventType.title.trim()
  const title = formatEventTypeTitle(eventTitle, hostName)

  const duration = formatDurationBadge(eventType.durationMinutes, eventType.durationOptions)
  const resolvedLocation = resolveLocationDisplay(eventType.locationType, eventType.location)
  const chips = [
    duration,
    ...(eventType.requiresApproval ? ["承認制"] : []),
    ...(resolvedLocation?.label ? [resolvedLocation.label] : [])
  ]
  const summary = chips.join(" / ")

  const rawDescription = eventType.description.trim()
  const description = rawDescription
    ? normalizeOgpText(`${summary} — ${rawDescription}`)
    : normalizeOgpText(
        hostName
          ? `${hostName} との「${eventTitle}」（${summary}）をオンラインで予約できます。`
          : `「${eventTitle}」（${summary}）をオンラインで予約できます。`
      )

  return {
    title,
    description,
    url: `${origin}/book/${encodeURIComponent(eventType.slug)}`,
    imageUrl: `${origin}${OGP_IMAGE_PATH}`,
    imageAlt: title,
    siteName: OGP_SITE_NAME,
    type: "website",
    locale: OGP_LOCALE
  }
}

export function buildNotFoundEventTypeOgp(origin: string, pathname: string): OgpMetadata {
  const normalizedPath = pathname.startsWith("/") ? pathname : `/${pathname}`
  return {
    title: OGP_NOT_FOUND_EVENT_TITLE,
    description: "指定された予約メニューは存在しないか、現在公開されていません。",
    url: `${origin}${normalizedPath}`,
    imageUrl: `${origin}${OGP_IMAGE_PATH}`,
    imageAlt: OGP_SITE_NAME,
    siteName: OGP_SITE_NAME,
    type: "website",
    locale: OGP_LOCALE,
    robots: "noindex, nofollow"
  }
}

export function buildBookingConfirmationOgp(origin: string, pathname: string): OgpMetadata {
  const normalizedPath = pathname.startsWith("/") ? pathname : `/${pathname}`
  return {
    title: OGP_BOOKING_CONFIRMATION_TITLE,
    description: `${OGP_SITE_NAME} の予約確認・日程変更・キャンセルページです。`,
    url: `${origin}${normalizedPath}`,
    imageUrl: `${origin}${OGP_IMAGE_PATH}`,
    imageAlt: OGP_SITE_NAME,
    siteName: OGP_SITE_NAME,
    type: "website",
    locale: OGP_LOCALE,
    robots: "noindex, nofollow"
  }
}

export function renderOgpMetaTags(metadata: OgpMetadata): string {
  const lines: Array<string> = [
    `    <meta name="description" content="${escapeHtml(metadata.description)}" />`
  ]

  if (metadata.robots) {
    lines.push(`    <meta name="robots" content="${escapeHtml(metadata.robots)}" />`)
  }

  lines.push(
    `    <meta property="og:type" content="${escapeHtml(metadata.type)}" />`,
    `    <meta property="og:site_name" content="${escapeHtml(metadata.siteName)}" />`,
    `    <meta property="og:locale" content="${escapeHtml(metadata.locale)}" />`,
    `    <meta property="og:url" content="${escapeHtml(metadata.url)}" />`,
    `    <meta property="og:title" content="${escapeHtml(metadata.title)}" />`,
    `    <meta property="og:description" content="${escapeHtml(metadata.description)}" />`,
    `    <meta property="og:image" content="${escapeHtml(metadata.imageUrl)}" />`,
    `    <meta property="og:image:width" content="${OGP_IMAGE_WIDTH}" />`,
    `    <meta property="og:image:height" content="${OGP_IMAGE_HEIGHT}" />`,
    `    <meta property="og:image:type" content="${OGP_IMAGE_TYPE}" />`,
    `    <meta property="og:image:alt" content="${escapeHtml(metadata.imageAlt)}" />`,
    `    <meta name="twitter:card" content="summary_large_image" />`,
    `    <meta name="twitter:title" content="${escapeHtml(metadata.title)}" />`,
    `    <meta name="twitter:description" content="${escapeHtml(metadata.description)}" />`,
    `    <meta name="twitter:image" content="${escapeHtml(metadata.imageUrl)}" />`,
    `    <meta name="twitter:image:alt" content="${escapeHtml(metadata.imageAlt)}" />`
  )

  return lines.join("\n")
}

const MANAGED_META_TAG_REGEX =
  /[ \t]*<meta\b[^>]*\b(?:name\s*=\s*(?:"(?:description|robots|twitter:[^"]+)"|'(?:description|robots|twitter:[^']+)')|property\s*=\s*(?:"og:[^"]+"|'og:[^']+'))[^>]*\/?>[ \t]*\r?\n?/gi

const HEAD_BLOCK_REGEX = /(<head\b[^>]*>)([\s\S]*?)(<\/head>)/i
const TITLE_TAG_REGEX = /<title\b[^>]*>[\s\S]*?<\/title>/i

export function applyOgpToHtml(html: string, metadata: OgpMetadata): string {
  const titleTag = `<title>${escapeHtml(metadata.title)}</title>`
  const metaBlock = renderOgpMetaTags(metadata)

  if (!HEAD_BLOCK_REGEX.test(html)) {
    return html
  }

  return html.replace(HEAD_BLOCK_REGEX, (_match, openTag: string, inner: string, closeTag: string) => {
    const cleanedInner = inner.replace(MANAGED_META_TAG_REGEX, "")
    if (TITLE_TAG_REGEX.test(cleanedInner)) {
      const updatedInner = cleanedInner.replace(TITLE_TAG_REGEX, () => `${titleTag}\n${metaBlock}`)
      return `${openTag}${updatedInner}${closeTag}`
    }
    const separator = cleanedInner.endsWith("\n") ? "" : "\n"
    return `${openTag}${cleanedInner}${separator}    ${titleTag}\n${metaBlock}\n  ${closeTag}`
  })
}
