import { Link2, MapPin } from "lucide-react"
import { detectUrlServiceBrand } from "../../../../shared/location.ts"
import type { LocationType } from "../../../../shared/schemas.ts"
import { ServiceBrandIcon } from "../../LocationDisplay.tsx"

export function EventTypeLocationField({
  locationType,
  location,
  onChangeType,
  onChangeLocation
}: {
  readonly locationType: LocationType
  readonly location: string
  readonly onChangeType: (next: LocationType) => void
  readonly onChangeLocation: (next: string) => void
}) {
  const detected = locationType === "url" ? detectUrlServiceBrand(location) : null
  const serviceLabel =
    detected === "discord" ? "Discord" : detected === "slack" ? "Slack" : "Google Meet"

  return (
    <div>
      <span className="block text-xs font-medium text-zinc-700">会議場所</span>
      <div className="mt-1.5 grid grid-cols-3 gap-2">
        {(
          [
            {
              value: "google_meet",
              label: "Google Meet",
              icon: (active: boolean) => (
                <ServiceBrandIcon brand="google_meet" className="h-4 w-4" monochrome={active} />
              )
            },
            {
              value: "url",
              label: "URL",
              icon: (active: boolean) => (
                <Link2 className={`h-4 w-4 ${active ? "text-white" : "text-zinc-500"}`} />
              )
            },
            {
              value: "plain_text",
              label: "Plain Text",
              icon: (active: boolean) => (
                <MapPin className={`h-4 w-4 ${active ? "text-white" : "text-zinc-500"}`} />
              )
            }
          ] as const
        ).map((opt) => {
          const active = locationType === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChangeType(opt.value)}
              className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition ${
                active
                  ? "border-zinc-900 bg-zinc-900 text-white"
                  : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
              }`}
            >
              {opt.icon(active)}
              <span>{opt.label}</span>
            </button>
          )
        })}
      </div>

      {locationType === "google_meet" && (
        <div className="mt-2 flex items-start gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-xs text-zinc-600">
          <ServiceBrandIcon brand="google_meet" className="mt-0.5 h-4 w-4" />
          <p>
            Google Calendar が書き込み先として連携されている場合、予約確定時に Google Meet の会議
            URL が自動発行されます。
          </p>
        </div>
      )}

      {locationType === "url" && (
        <div className="mt-2">
          <input
            type="url"
            required
            value={location}
            onChange={(e) => onChangeLocation(e.target.value)}
            placeholder="https://discord.gg/... / https://app.slack.com/..."
            className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-900"
          />
          {detected ? (
            <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-md bg-zinc-100 px-2 py-1 text-[11px] font-medium text-zinc-700">
              <ServiceBrandIcon brand={detected} className="h-3.5 w-3.5" />
              <span>{serviceLabel} としてロゴ付きで表示されます</span>
            </div>
          ) : (
            <p className="mt-1 text-[11px] text-zinc-500">
              Discord・Slack の URL を入力すると自動でサービスロゴが表示されます。
            </p>
          )}
        </div>
      )}

      {locationType === "plain_text" && (
        <input
          type="text"
          value={location}
          onChange={(e) => onChangeLocation(e.target.value)}
          placeholder="渋谷オフィス / オンライン（予約確定後にURLをご案内）など"
          className="mt-2 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-900"
        />
      )}
    </div>
  )
}
