import { Effect } from "effect"
import { verifyCloudflareAccess } from "./auth/cloudflareAccess.ts"
import { dbUpdateHostAvatarDataUrl } from "./db/repository.ts"
import { makeWorkerEnvLayer } from "./env.ts"

export const AVATAR_DATA_URL_PREFIX = "data:image/avif;base64,"
export const MAX_AVATAR_UPLOAD_BYTES = 5 * 1024 * 1024 // 5 MiB
export const MAX_AVATAR_COMPRESSED_BYTES = 512 * 1024 // 512 KiB (safely fits D1 text column limits after base64)
export const AVATAR_OUTPUT_SIZE = 512
export const AVATAR_AVIF_QUALITY = 80

const BASE64_BODY_REGEX = /^[A-Za-z0-9+/]+={0,2}$/

export const ALLOWED_AVATAR_MIME_TYPES: ReadonlySet<string> = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/gif"
])

export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000
  const parts: string[] = []
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize)
    parts.push(String.fromCharCode(...chunk))
  }
  return btoa(parts.join(""))
}

export function encodeAvifToDataUrl(avifBytes: ArrayBuffer | Uint8Array): string {
  const bytes = avifBytes instanceof Uint8Array ? avifBytes : new Uint8Array(avifBytes)
  return `${AVATAR_DATA_URL_PREFIX}${bytesToBase64(bytes)}`
}

export function normalizeAvatarDataUrl(value: string): string | null {
  if (!value.startsWith(AVATAR_DATA_URL_PREFIX)) {
    return null
  }
  const base64 = value.slice(AVATAR_DATA_URL_PREFIX.length)
  if (base64.length === 0 || base64.length % 4 !== 0 || !BASE64_BODY_REGEX.test(base64)) {
    return null
  }
  return value
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" }
  })
}

export class AvatarCompressionError extends Error {
  readonly status: number
  readonly tag: "BadRequestError" | "InternalError"

  constructor(tag: "BadRequestError" | "InternalError", status: number, message: string) {
    super(message)
    this.name = "AvatarCompressionError"
    this.tag = tag
    this.status = status
  }
}

/**
 * Resizes and compresses an uploaded image to AVIF using the Cloudflare Images binding.
 * Guarantees that only compressed AVIF bytes are returned.
 */
export async function compressAvatarToAvif(
  images: ImagesBinding,
  inputBytes: Uint8Array
): Promise<ArrayBuffer> {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(inputBytes)
      controller.close()
    }
  })

  let result: ImageTransformationResult
  try {
    result = await images
      .input(stream)
      .transform({
        width: AVATAR_OUTPUT_SIZE,
        height: AVATAR_OUTPUT_SIZE,
        fit: "cover"
      })
      .output({
        format: "image/avif",
        quality: AVATAR_AVIF_QUALITY
      })
  } catch (err) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? Number((err as { code?: unknown }).code)
        : null
    if (code === 9412) {
      throw new AvatarCompressionError(
        "BadRequestError",
        400,
        "画像ファイルとして読み込めませんでした。JPEG / PNG / WebP / AVIF / GIF 形式の画像を指定してください。"
      )
    }
    const detail = err instanceof Error ? err.message : String(err)
    throw new AvatarCompressionError(
      "InternalError",
      500,
      `AVIF 圧縮に失敗しました: ${detail}`
    )
  }

  const outputContentType = result.contentType().toLowerCase()
  if (!outputContentType.startsWith("image/avif")) {
    throw new AvatarCompressionError(
      "InternalError",
      500,
      `AVIF 形式への変換結果が不正です (${outputContentType || "unknown"})。圧縮されていない画像は保存されません。`
    )
  }

  const transformedResponse = result.response()
  if (!transformedResponse.ok) {
    throw new AvatarCompressionError(
      "InternalError",
      500,
      `AVIF 変換レスポンスの取得に失敗しました (${transformedResponse.status})。`
    )
  }

  const avifBytes = await transformedResponse.arrayBuffer()
  if (avifBytes.byteLength === 0) {
    throw new AvatarCompressionError(
      "InternalError",
      500,
      "AVIF 圧縮後のデータが空でした。"
    )
  }

  if (avifBytes.byteLength > MAX_AVATAR_COMPRESSED_BYTES) {
    throw new AvatarCompressionError(
      "BadRequestError",
      400,
      "圧縮後の画像サイズが上限を超えました。別の画像を選択してください。"
    )
  }

  return avifBytes
}

interface UploadedBlobLike {
  readonly size: number
  readonly type: string
  arrayBuffer(): Promise<ArrayBuffer>
}

function isUploadedBlobLike(value: unknown): value is UploadedBlobLike {
  return (
    typeof value === "object" &&
    value !== null &&
    "size" in value &&
    typeof (value as { size: unknown }).size === "number" &&
    "type" in value &&
    typeof (value as { type: unknown }).type === "string" &&
    "arrayBuffer" in value &&
    typeof (value as { arrayBuffer: unknown }).arrayBuffer === "function"
  )
}

async function handleUploadAvatar(request: Request, env: Env): Promise<Response> {
  const authResult = await Effect.runPromise(
    verifyCloudflareAccess({
      env,
      headers: {
        "cf-access-jwt-assertion": request.headers.get("cf-access-jwt-assertion") ?? undefined,
        cookie: request.headers.get("cookie") ?? undefined
      }
    }).pipe(Effect.result)
  )

  if (authResult._tag === "Failure") {
    const err = authResult.failure
    const status = err._tag === "ForbiddenError" ? 403 : 401
    return jsonResponse(
      {
        _tag: err._tag,
        message: err.message,
        ...("loginUrl" in err && err.loginUrl ? { loginUrl: err.loginUrl } : {})
      },
      status
    )
  }

  if (!env.IMAGES) {
    return jsonResponse(
      {
        _tag: "InternalError",
        message: "Cloudflare Images バインディング (IMAGES) が設定されていません。"
      },
      500
    )
  }

  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return jsonResponse(
      {
        _tag: "BadRequestError",
        message: "multipart/form-data 形式で画像ファイルを送信してください。"
      },
      400
    )
  }

  const file = formData.get("file")
  if (!isUploadedBlobLike(file)) {
    return jsonResponse(
      {
        _tag: "BadRequestError",
        message: "アップロードする画像ファイルを選択してください。"
      },
      400
    )
  }

  if (file.size <= 0) {
    return jsonResponse(
      {
        _tag: "BadRequestError",
        message: "空のファイルはアップロードできません。"
      },
      400
    )
  }

  if (file.size > MAX_AVATAR_UPLOAD_BYTES) {
    return jsonResponse(
      {
        _tag: "BadRequestError",
        message: "画像サイズは 5MB 以下にしてください。"
      },
      400
    )
  }

  const mimeType = file.type.trim().toLowerCase()
  if (!ALLOWED_AVATAR_MIME_TYPES.has(mimeType)) {
    return jsonResponse(
      {
        _tag: "BadRequestError",
        message: "対応している画像形式は JPEG / PNG / WebP / AVIF / GIF です。"
      },
      400
    )
  }

  const inputBytes = new Uint8Array(await file.arrayBuffer())

  let avifBytes: ArrayBuffer
  try {
    avifBytes = await compressAvatarToAvif(env.IMAGES, inputBytes)
  } catch (err) {
    if (err instanceof AvatarCompressionError) {
      return jsonResponse({ _tag: err.tag, message: err.message }, err.status)
    }
    return jsonResponse(
      {
        _tag: "InternalError",
        message: err instanceof Error ? err.message : "AVIF 圧縮中にエラーが発生しました。"
      },
      500
    )
  }

  // Only persist the compressed AVIF data URL in D1 (never store the original image)
  const avatarDataUrl = encodeAvifToDataUrl(avifBytes)

  const EnvLive = makeWorkerEnvLayer(() => env)
  const updatedResult = await Effect.runPromise(
    dbUpdateHostAvatarDataUrl(avatarDataUrl).pipe(Effect.provide(EnvLive), Effect.result)
  )

  if (updatedResult._tag === "Failure") {
    return jsonResponse(
      {
        _tag: "InternalError",
        message: updatedResult.failure.message
      },
      500
    )
  }

  return jsonResponse(updatedResult.success, 200)
}

/**
 * Handles binary avatar upload endpoint directly using Web Standard Request/Response
 * (POST /api/admin/settings/avatar).
 * Returns null if the request should be handled by the Effect HttpApi router.
 */
export async function handleAvatarRequest(
  request: Request,
  env: Env
): Promise<Response | null> {
  const url = new URL(request.url)

  if (request.method === "POST" && url.pathname === "/api/admin/settings/avatar") {
    return handleUploadAvatar(request, env)
  }

  return null
}
