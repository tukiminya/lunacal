import { describe, expect, it, vi } from "vitest"
import {
  AVATAR_AVIF_QUALITY,
  AVATAR_OUTPUT_SIZE,
  AvatarCompressionError,
  avatarKeyToPublicUrl,
  compressAvatarToAvif,
  handleAvatarRequest,
  MAX_AVATAR_UPLOAD_BYTES
} from "./avatar.ts"
import type { Env } from "./env.ts"

function createMockImagesBinding(options?: {
  readonly outputContentType?: string
  readonly outputBytes?: Uint8Array<ArrayBuffer>
  readonly throwError?: unknown
}) {
  const transformSpy = vi.fn()
  const outputSpy = vi.fn()

  const binding = {
    input: vi.fn((_stream: ReadableStream<Uint8Array>) => ({
      transform: (opts: ImageTransform) => {
        transformSpy(opts)
        return {
          output: async (outOpts: ImageOutputOptions) => {
            outputSpy(outOpts)
            if (options?.throwError) {
              throw options.throwError
            }
            const bytes = options?.outputBytes ?? new Uint8Array([0x00, 0x00, 0x00, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66])
            const ct = options?.outputContentType ?? "image/avif"
            return {
              contentType: () => ct,
              response: () => new Response(bytes, { status: 200, headers: { "content-type": ct } }),
              image: () =>
                new ReadableStream<Uint8Array>({
                  start(controller) {
                    controller.enqueue(bytes)
                    controller.close()
                  }
                })
            }
          }
        }
      }
    }))
  } as unknown as ImagesBinding

  return { binding, transformSpy, outputSpy }
}

describe("avatarKeyToPublicUrl", () => {
  it("converts valid avatar R2 key to public URL", () => {
    expect(avatarKeyToPublicUrl("avatars/avt_0123456789abcdef.avif")).toBe(
      "/api/public/avatar/avt_0123456789abcdef.avif"
    )
  })

  it("returns null for empty, invalid extension, or traversal keys", () => {
    expect(avatarKeyToPublicUrl("")).toBeNull()
    expect(avatarKeyToPublicUrl("avatars/avt_0123456789abcdef.png")).toBeNull()
    expect(avatarKeyToPublicUrl("avatars/../secret.avif")).toBeNull()
    expect(avatarKeyToPublicUrl("other/avt_0123456789abcdef.avif")).toBeNull()
  })
})

describe("compressAvatarToAvif", () => {
  it("transforms image to 512x512 cover AVIF and returns compressed bytes", async () => {
    const compressedBytes = new Uint8Array([1, 2, 3, 4, 5])
    const { binding, transformSpy, outputSpy } = createMockImagesBinding({
      outputBytes: compressedBytes
    })

    const result = await compressAvatarToAvif(binding, new Uint8Array([9, 9, 9, 9, 9, 9, 9, 9]))

    expect(transformSpy).toHaveBeenCalledWith({
      width: AVATAR_OUTPUT_SIZE,
      height: AVATAR_OUTPUT_SIZE,
      fit: "cover"
    })
    expect(outputSpy).toHaveBeenCalledWith({
      format: "image/avif",
      quality: AVATAR_AVIF_QUALITY
    })
    expect(new Uint8Array(result)).toEqual(compressedBytes)
  })

  it("rejects when Cloudflare Images returns non-AVIF output", async () => {
    const { binding } = createMockImagesBinding({
      outputContentType: "image/png"
    })

    await expect(compressAvatarToAvif(binding, new Uint8Array([1, 2, 3]))).rejects.toThrow(
      AvatarCompressionError
    )
  })

  it("maps ImagesError 9412 (invalid image) to 400 BadRequestError", async () => {
    const { binding } = createMockImagesBinding({
      throwError: Object.assign(new Error("Input is not an image"), { code: 9412 })
    })

    await expect(compressAvatarToAvif(binding, new Uint8Array([1, 2, 3]))).rejects.toMatchObject({
      status: 400,
      tag: "BadRequestError"
    })
  })
})

describe("handleAvatarRequest", () => {
  it("serves AVIF from R2 with immutable cache headers and handles 304", async () => {
    const avifBytes = new Uint8Array([10, 20, 30])
    const bucket = {
      get: vi.fn(async (key: string) => {
        if (key !== "avatars/avt_0123456789abcdef.avif") return null
        return {
          body: new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(avifBytes)
              controller.close()
            }
          }),
          httpMetadata: { contentType: "image/avif" },
          httpEtag: '"etag-123"'
        }
      })
    } as unknown as R2Bucket

    const env = { DB: {} as D1Database, AVATARS_BUCKET: bucket } as Env

    const res = await handleAvatarRequest(
      new Request("https://example.com/api/public/avatar/avt_0123456789abcdef.avif"),
      env
    )
    expect(res?.status).toBe(200)
    expect(res?.headers.get("content-type")).toBe("image/avif")
    expect(res?.headers.get("cache-control")).toContain("immutable")
    expect(new Uint8Array(await res!.arrayBuffer())).toEqual(avifBytes)

    const notModified = await handleAvatarRequest(
      new Request("https://example.com/api/public/avatar/avt_0123456789abcdef.avif", {
        headers: { "if-none-match": '"etag-123"' }
      }),
      env
    )
    expect(notModified?.status).toBe(304)
  })

  it("rejects invalid filenames on GET with 404", async () => {
    const bucket = { get: vi.fn() } as unknown as R2Bucket
    const env = { DB: {} as D1Database, AVATARS_BUCKET: bucket } as Env

    const res = await handleAvatarRequest(
      new Request("https://example.com/api/public/avatar/invalid.png"),
      env
    )
    expect(res?.status).toBe(404)
    expect(bucket.get).not.toHaveBeenCalled()
  })

  it("rejects unsupported MIME types and oversized files before calling Images/R2", async () => {
    const { binding } = createMockImagesBinding()
    const bucket = { put: vi.fn() } as unknown as R2Bucket
    const env = {
      DB: {} as D1Database,
      AVATARS_BUCKET: bucket,
      IMAGES: binding,
      DEV_ADMIN_EMAIL: "admin@lunacal.local"
    } as Env

    const badMimeForm = new FormData()
    badMimeForm.append("file", new File([new Uint8Array([1, 2, 3])], "test.svg", { type: "image/svg+xml" }))
    const badMimeRes = await handleAvatarRequest(
      new Request("https://example.com/api/admin/settings/avatar", {
        method: "POST",
        body: badMimeForm
      }),
      env
    )
    expect(badMimeRes?.status).toBe(400)
    expect(bucket.put).not.toHaveBeenCalled()

    const bigForm = new FormData()
    bigForm.append(
      "file",
      new File([new Uint8Array(MAX_AVATAR_UPLOAD_BYTES + 1)], "huge.png", { type: "image/png" })
    )
    const bigRes = await handleAvatarRequest(
      new Request("https://example.com/api/admin/settings/avatar", {
        method: "POST",
        body: bigForm
      }),
      env
    )
    expect(bigRes?.status).toBe(400)
    expect(bucket.put).not.toHaveBeenCalled()
  })
})
