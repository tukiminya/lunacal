import { useEffect, useState } from "react"

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/)
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase()
  }
  return name.trim().slice(0, 2).toUpperCase() || "LC"
}

const SIZE_CLASSES = {
  sm: "h-7 w-7 text-[11px]",
  md: "h-12 w-12 text-sm",
  lg: "h-16 w-16 text-lg"
} as const

export function HostAvatar({
  name,
  avatarUrl,
  size = "lg",
  className = ""
}: {
  readonly name: string
  readonly avatarUrl: string | null | undefined
  readonly size?: keyof typeof SIZE_CLASSES
  readonly className?: string
}) {
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [avatarUrl])

  const sizeClass = SIZE_CLASSES[size]

  if (avatarUrl && !failed) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        onError={() => setFailed(true)}
        className={`${sizeClass} shrink-0 rounded-full bg-zinc-100 object-cover ${className}`}
      />
    )
  }

  return (
    <div
      className={`${sizeClass} flex shrink-0 items-center justify-center rounded-full bg-zinc-900 font-semibold text-white ${className}`}
    >
      {getInitials(name)}
    </div>
  )
}
