export const MIN_DURATION_MINUTES = 5
export const MAX_DURATION_MINUTES = 480
export const MAX_DURATION_OPTIONS = 8

export function normalizeDurationOptions(
  rawOptions: ReadonlyArray<number> | undefined
):
  | { readonly ok: true; readonly options: Array<number> }
  | { readonly ok: false; readonly message: string } {
  if (!rawOptions || rawOptions.length === 0) {
    return { ok: true, options: [] }
  }

  const unique = new Set<number>()
  for (const val of rawOptions) {
    if (!Number.isInteger(val) || val < MIN_DURATION_MINUTES || val > MAX_DURATION_MINUTES) {
      return {
        ok: false,
        message: `選択可能な所要時間は${MIN_DURATION_MINUTES}〜${MAX_DURATION_MINUTES}分の整数で指定してください。`
      }
    }
    unique.add(val)
  }

  const sorted = Array.from(unique).sort((a, b) => a - b)
  if (sorted.length > MAX_DURATION_OPTIONS) {
    return {
      ok: false,
      message: `選択可能な所要時間は最大${MAX_DURATION_OPTIONS}個まで設定できます。`
    }
  }

  // Only 1 option is equivalent to fixed duration
  if (sorted.length === 1) {
    return { ok: true, options: [] }
  }

  return { ok: true, options: sorted }
}

export function parseDurationOptionsJson(raw: string | null | undefined): Array<number> {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const nums = parsed.filter(
      (n): n is number =>
        typeof n === "number" &&
        Number.isInteger(n) &&
        n >= MIN_DURATION_MINUTES &&
        n <= MAX_DURATION_MINUTES
    )
    const uniqueSorted = Array.from(new Set(nums)).sort((a, b) => a - b)
    return uniqueSorted.length >= 2 ? uniqueSorted : []
  } catch {
    return []
  }
}

export function resolveEffectiveDuration(
  eventType: {
    readonly durationMinutes: number
    readonly durationOptions: ReadonlyArray<number>
  },
  requested: number | string | undefined
):
  | { readonly ok: true; readonly durationMinutes: number }
  | { readonly ok: false; readonly message: string } {
  if (requested === undefined || requested === "") {
    return { ok: true, durationMinutes: eventType.durationMinutes }
  }

  const parsed =
    typeof requested === "number"
      ? requested
      : /^\d+$/.test(requested.trim())
        ? Number(requested.trim())
        : Number.NaN

  if (!Number.isInteger(parsed) || parsed < MIN_DURATION_MINUTES || parsed > MAX_DURATION_MINUTES) {
    return {
      ok: false,
      message: "無効な所要時間が指定されました。"
    }
  }

  if (eventType.durationOptions.length >= 2) {
    if (!eventType.durationOptions.includes(parsed)) {
      return {
        ok: false,
        message: "選択された所要時間はこの予約メニューでは利用できません。"
      }
    }
    return { ok: true, durationMinutes: parsed }
  }

  if (parsed !== eventType.durationMinutes) {
    return {
      ok: false,
      message: `この予約メニューの所要時間は ${eventType.durationMinutes} 分固定です。`
    }
  }

  return { ok: true, durationMinutes: parsed }
}

export function formatDurationBadge(
  durationMinutes: number,
  durationOptions: ReadonlyArray<number>
): string {
  if (durationOptions.length < 2) {
    return `${durationMinutes}分`
  }
  if (durationOptions.length <= 4) {
    return `${durationOptions.join(" / ")}分`
  }
  return `${durationOptions[0]}〜${durationOptions[durationOptions.length - 1]}分`
}
