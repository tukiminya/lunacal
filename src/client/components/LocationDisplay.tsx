import { ExternalLink, Link2, MapPin } from "lucide-react"
import { siDiscord, siGooglemeet } from "simple-icons"
import {
  type LocationServiceBrand,
  resolveLocationDisplay
} from "../../shared/location.ts"
import type { LocationType } from "../../shared/schemas.ts"

// Simple Icons removed `siSlack` in v13+; use the standard Simple Icons 24x24 Slack SVG path.
const SLACK_SIMPLE_ICON = {
  title: "Slack",
  hex: "4A154B",
  path: "M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52zM6.313 15.165a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313zM8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834zM8.834 6.313a2.528 2.528 0 0 1 2.521 2.521 2.528 2.528 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312zM18.956 8.834a2.528 2.528 0 0 1 2.522-2.521A2.528 2.528 0 0 1 24 8.834a2.528 2.528 0 0 1-2.522 2.521h-2.522V8.834zM17.688 8.834a2.528 2.528 0 0 1-2.523 2.521 2.527 2.527 0 0 1-2.52-2.521V2.522A2.527 2.527 0 0 1 15.165 0a2.528 2.528 0 0 1 2.523 2.522v6.312zM15.165 18.956a2.528 2.528 0 0 1 2.523 2.522A2.528 2.528 0 0 1 15.165 24a2.527 2.527 0 0 1-2.52-2.522v-2.522h2.52zM15.165 17.688a2.527 2.527 0 0 1-2.52-2.523 2.526 2.526 0 0 1 2.52-2.52h6.313A2.527 2.527 0 0 1 24 15.165a2.528 2.528 0 0 1-2.522 2.523h-6.313z"
} as const

const BRAND_ICONS = {
  google_meet: siGooglemeet,
  discord: siDiscord,
  slack: SLACK_SIMPLE_ICON
} as const

export function ServiceBrandIcon({
  brand,
  className = "h-3.5 w-3.5",
  monochrome = false
}: {
  readonly brand: Exclude<LocationServiceBrand, null>
  readonly className?: string
  readonly monochrome?: boolean
}) {
  const icon = BRAND_ICONS[brand]
  return (
    <svg
      viewBox="0 0 24 24"
      role="img"
      aria-label={icon.title}
      className={`shrink-0 ${className}`}
      fill={monochrome ? "currentColor" : `#${icon.hex}`}
    >
      <path d={icon.path} />
    </svg>
  )
}

export function LocationDisplay({
  locationType,
  location,
  showLink = false,
  iconClassName = "h-3.5 w-3.5",
  className = ""
}: {
  readonly locationType: LocationType
  readonly location: string
  readonly showLink?: boolean
  readonly iconClassName?: string
  readonly className?: string
}) {
  const resolved = resolveLocationDisplay(locationType, location)
  if (!resolved) return null

  const icon = resolved.brand ? (
    <ServiceBrandIcon brand={resolved.brand} className={iconClassName} />
  ) : locationType === "url" ? (
    <Link2 className={`shrink-0 text-zinc-400 ${iconClassName}`} />
  ) : (
    <MapPin className={`shrink-0 text-zinc-400 ${iconClassName}`} />
  )

  if (showLink && resolved.href) {
    return (
      <div className={`min-w-0 ${className}`}>
        <div className="flex items-center gap-1.5">
          {icon}
          <a
            href={resolved.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-w-0 items-center gap-1 font-medium text-zinc-900 underline decoration-zinc-300 underline-offset-2 transition hover:decoration-zinc-900"
          >
            <span className="truncate">{resolved.label}</span>
            <ExternalLink className="h-3 w-3 shrink-0 text-zinc-400" />
          </a>
        </div>
        {resolved.brand && (
          <p className="mt-0.5 truncate pl-5 text-xs text-zinc-500">{resolved.href}</p>
        )}
      </div>
    )
  }

  return (
    <span className={`inline-flex min-w-0 items-center gap-1.5 ${className}`}>
      {icon}
      <span className="truncate">{resolved.label}</span>
    </span>
  )
}
