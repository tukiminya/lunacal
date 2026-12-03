import { Loader2 } from "lucide-react"
import { useEffect, useRef, useState } from "react"

const TURNSTILE_SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"

interface TurnstileRenderOptions {
  readonly sitekey: string
  readonly theme?: "light" | "dark" | "auto"
  readonly language?: string
  readonly callback?: (token: string) => void
  readonly "expired-callback"?: () => void
  readonly "error-callback"?: () => void
  readonly "timeout-callback"?: () => void
}

interface TurnstileApi {
  readonly render: (container: HTMLElement, options: TurnstileRenderOptions) => string
  readonly reset: (widgetId?: string) => void
  readonly remove: (widgetId: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

let scriptLoadPromise: Promise<TurnstileApi> | null = null

function loadTurnstileScript(): Promise<TurnstileApi> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Turnstile requires a browser environment"))
  }
  if (window.turnstile) {
    return Promise.resolve(window.turnstile)
  }
  if (scriptLoadPromise) {
    return scriptLoadPromise
  }

  scriptLoadPromise = new Promise<TurnstileApi>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${TURNSTILE_SCRIPT_SRC}"]`
    )
    const onLoad = () => {
      if (window.turnstile) {
        resolve(window.turnstile)
      } else {
        scriptLoadPromise = null
        reject(new Error("Turnstile API did not initialize"))
      }
    }
    const onError = () => {
      scriptLoadPromise = null
      reject(new Error("Failed to load Cloudflare Turnstile script"))
    }

    if (existing) {
      existing.addEventListener("load", onLoad, { once: true })
      existing.addEventListener("error", onError, { once: true })
      return
    }

    const script = document.createElement("script")
    script.src = TURNSTILE_SCRIPT_SRC
    script.async = true
    script.defer = true
    script.addEventListener("load", onLoad, { once: true })
    script.addEventListener("error", onError, { once: true })
    document.head.appendChild(script)
  })

  return scriptLoadPromise
}

interface TurnstileWidgetProps {
  readonly siteKey: string
  readonly resetKey: number
  readonly onVerify: (token: string) => void
  readonly onExpire: () => void
  readonly onError: () => void
}

export function TurnstileWidget({
  siteKey,
  resetKey,
  onVerify,
  onExpire,
  onError
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const widgetIdRef = useRef<string | null>(null)
  const callbacksRef = useRef({ onVerify, onExpire, onError })
  callbacksRef.current = { onVerify, onExpire, onError }

  const [isLoading, setIsLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    setIsLoading(true)
    setLoadFailed(false)

    loadTurnstileScript()
      .then((turnstile) => {
        if (cancelled || !containerRef.current) return
        setIsLoading(false)
        const id = turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme: "light",
          language: "ja",
          callback: (token) => callbacksRef.current.onVerify(token),
          "expired-callback": () => callbacksRef.current.onExpire(),
          "timeout-callback": () => callbacksRef.current.onExpire(),
          "error-callback": () => callbacksRef.current.onError()
        })
        widgetIdRef.current = id
      })
      .catch(() => {
        if (cancelled) return
        setIsLoading(false)
        setLoadFailed(true)
        callbacksRef.current.onError()
      })

    return () => {
      cancelled = true
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current)
        } catch {
          // ignore teardown errors
        }
      }
      widgetIdRef.current = null
    }
  }, [siteKey])

  useEffect(() => {
    if (resetKey === 0) return
    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current)
      } catch {
        // ignore reset errors
      }
    }
  }, [resetKey])

  return (
    <div className="pt-1">
      {isLoading && (
        <div className="flex h-[65px] items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-500">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ボット検証を読み込み中...
        </div>
      )}
      {loadFailed && (
        <p className="text-xs text-rose-600">
          ボット検証ウィジェットの読み込みに失敗しました。ページを再読み込みしてください。
        </p>
      )}
      <div ref={containerRef} />
    </div>
  )
}
