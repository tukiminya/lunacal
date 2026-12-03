import { Effect } from "effect"
import { verifyCloudflareAccess } from "./auth/cloudflareAccess.ts"
import { dbUpdateHostAvatarKey } from "./db/repository.ts"
import { makeWorkerEnvLayer, type Env } from "./env.ts"

export const AVATAR_KEY_PREFIX = "avatars/"
export const AVATAR_FILENAME_REGEX = /^avt_[a-f0-9]{16}\.avif$/
export const MAX_AVATAR_UPLOAD_BYTES = 5 * 1024 * 1024 // 5 MiB
export const AVATAR_OUTPUT_SIZE = 512
export const AVATAR_AVIF_QUALITY = 80

export const ALLOWED_AVATAR_MIME_TYPES: ReadonlySet<string> = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/gif"
])

export function avatarKeyToPublicUrl(avatarKey: string): string | null {
  if (!avatarKey.startsWith(AVATAR_KEY_PREFIX)) {
    return null
  }
  const filename = avatarKey.slice(AVATAR_KEY_PREFIX.length)
  if (!AVATAR_FILENAME_REGEX.test(filename)) {
    return null
  }
  return `/api/public/avatar/${filename}`
}

export function generateAvatarKey(): string {
  const id = `avt_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`
  return `${AVATAR_KEY_PREFIX}${id}.avif`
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

async function handleGetAvatar(
  request: Request,
  env: Env,
  filename: string
): Promise<Response> {
  if (!AVATAR_FILENAME_REGEX.test(filename) || !env.AVATARS_BUCKET) {
    return new Response("Not Found", { status: 404 })
  }

  const key = `${AVATAR_KEY_PREFIX}${filename}`
  const object = await env.AVATARS_BUCKET.get(key)
  if (!object) {
    return new Response("Not Found", { status: 404 })
  }

  const headers = new Headers()
  headers.set("content-type", object.httpMetadata?.contentType || "image/avif")
  headers.set("cache-control", "public, max-age=31536000, immutable")
  headers.set("x-content-type-options", "nosniff")
  if (object.httpEtag) {
    headers.set("etag", object.httpEtag)
  }

  const ifNoneMatch = request.headers.get("if-none-match")
  if (ifNoneMatch && object.httpEtag && ifNoneMatch === object.httpEtag) {
    return new Response(null, { status: 304, headers })
  }

  return new Response(request.method === "HEAD" ? null : object.body, {
    status: 200,
    headers
  })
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

  if (!env.AVATARS_BUCKET) {
    return jsonResponse(
      {
        _tag: "InternalError",
        message: "R2 バケット (AVATARS_BUCKET) が設定されていません。"
      },
      500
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

  // Only upload the compressed AVIF bytes to R2 (never store the original image)
  const newKey = generateAvatarKey()
  try {
    await env.AVATARS_BUCKET.put(newKey, avifBytes, {
      httpMetadata: {
        contentType: "image/avif",
        cacheControl: "public, max-age=31536000, immutable"
      }
    })
  } catch (err) {
    return jsonResponse(
      {
        _tag: "InternalError",
        message: `R2 へのアップロードに失敗しました: ${err instanceof Error ? err.message : String(err)}`
      },
      500
    )
  }

  const EnvLive = makeWorkerEnvLayer(() => env)
  const updatedResult = await Effect.runPromise(
    dbUpdateHostAvatarKey(newKey).pipe(Effect.provide(EnvLive), Effect.result)
  )

  if (updatedResult._tag === "Failure") {
    // Clean up newly uploaded object if DB persistence failed
    try {
      await env.AVATARS_BUCKET.delete(newKey)
    } catch {
      // best-effort cleanup
    }
    return jsonResponse(
      {
        _tag: "InternalError",
        message: updatedResult.failure.message
      },
      500
    )
  }

  const { previousAvatarKey, settings } = updatedResult.success
  if (previousAvatarKey && previousAvatarKey !== newKey) {
    try {
      await env.AVATARS_BUCKET.delete(previousAvatarKey)
    } catch {
      // best-effort cleanup of previous avatar
    }
  }

  return jsonResponse(settings, 200)
}

/**
 * Handles binary avatar endpoints directly using Web Standard Request/Response
 * (GET/HEAD /api/public/avatar/:filename and POST /api/admin/settings/avatar).
 * Returns null if the request should be handled by the Effect HttpApi router.
 */
export async function handleAvatarRequest(
  request: Request,
  env: Env
): Promise<Response | null> {
  const url = new URL(request.url)

  if (
    (request.method === "GET" || request.method === "HEAD") &&
    url.pathname.startsWith("/api/public/avatar/")
  ) {
    const filename = url.pathname.slice("/api/public/avatar/".length)
    return handleGetAvatar(request, env, filename)
  }

  if (request.method === "POST" && url.pathname === "/api/admin/settings/avatar") {
    return handleUploadAvatar(request, env)
  }

  return null
}
