import { describe, expect, it, vi } from "vitest"
import {
  AVATAR_AVIF_QUALITY,
  AVATAR_OUTPUT_SIZE,
  AvatarCompressionError,
  bytesToBase64,
  compressAvatarToAvif,
  encodeAvifToDataUrl,
  handleAvatarRequest,
  MAX_AVATAR_COMPRESSED_BYTES,
  MAX_AVATAR_UPLOAD_BYTES,
  normalizeAvatarDataUrl
} from "./avatar.ts"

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
            const bytes =
              options?.outputBytes ??
              new Uint8Array([0x00, 0x00, 0x00, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66])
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

function createMockHostSettingsD1() {
  let savedAvatarDataUrl = ""
  let savedUpdatedAt = "2026-12-04T00:00:00.000Z"

  const db = {
    prepare: vi.fn((sql: string) => {
      let bound: unknown[] = []
      const stmt = {
        bind: (...args: unknown[]) => {
          bound = args
          return stmt
        },
        all: async () => {
          if (sql.includes("INSERT INTO host_settings")) {
            savedAvatarDataUrl = String(bound[0] ?? "")
            savedUpdatedAt = String(bound[1] ?? savedUpdatedAt)
            return { results: [], success: true, meta: {} }
          }
          return {
            results: [
              {
                id: 1,
                name: "Owner",
                bio: "Hello",
                timezone: "Asia/Tokyo",
                avatar_data_url: savedAvatarDataUrl,
                updated_at: savedUpdatedAt
              }
            ],
            success: true,
            meta: {}
          }
        }
      }
      return stmt
    })
  } as unknown as D1Database

  return {
    db,
    getSavedAvatarDataUrl: () => savedAvatarDataUrl
  }
}

describe("base64 and avatar data URL helpers", () => {
  it("encodes binary bytes (including payloads larger than 32 KiB) to AVIF data URL", () => {
    expect(encodeAvifToDataUrl(new Uint8Array([1, 2, 3]))).toBe("data:image/avif;base64,AQID")

    const large = new Uint8Array(70_000)
    for (let i = 0; i < large.length; i += 1) {
      large[i] = i & 0xff
    }
    const encoded = bytesToBase64(large)
    expect(encoded).toBe(Buffer.from(large).toString("base64"))
  })

  it("accepts only valid AVIF base64 data URLs", () => {
    const valid = encodeAvifToDataUrl(new Uint8Array([10, 20, 30, 40]))
    expect(normalizeAvatarDataUrl(valid)).toBe(valid)

    expect(normalizeAvatarDataUrl("")).toBeNull()
    expect(normalizeAvatarDataUrl("avatars/avt_0123456789abcdef.avif")).toBeNull()
    expect(normalizeAvatarDataUrl("data:image/png;base64,AQID")).toBeNull()
    expect(normalizeAvatarDataUrl("data:image/avif;base64,")).toBeNull()
    expect(normalizeAvatarDataUrl("data:image/avif;base64,not*valid")).toBeNull()
    expect(normalizeAvatarDataUrl("data:image/avif;base64,abc")).toBeNull()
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

  it("rejects when compressed AVIF exceeds the D1 storage size limit", async () => {
    const { binding } = createMockImagesBinding({
      outputBytes: new Uint8Array(MAX_AVATAR_COMPRESSED_BYTES + 1)
    })

    await expect(compressAvatarToAvif(binding, new Uint8Array([1, 2, 3]))).rejects.toMatchObject({
      status: 400,
      tag: "BadRequestError"
    })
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
  it("ignores legacy GET /api/public/avatar/* requests", async () => {
    const env = { DB: {} as D1Database } as Env

    const res = await handleAvatarRequest(
      new Request("https://example.com/api/public/avatar/avt_0123456789abcdef.avif"),
      env
    )
    expect(res).toBeNull()
  })

  it("compresses uploaded image to AVIF and stores base64 data URL in D1", async () => {
    const compressedBytes = new Uint8Array([10, 20, 30, 40])
    const { binding } = createMockImagesBinding({ outputBytes: compressedBytes })
    const { db, getSavedAvatarDataUrl } = createMockHostSettingsD1()
    const env = {
      DB: db,
      IMAGES: binding,
      DEV_ADMIN_EMAIL: "admin@lunacal.local"
    } as Env

    const form = new FormData()
    form.append("file", new File([new Uint8Array([1, 2, 3, 4])], "avatar.png", { type: "image/png" }))

    const res = await handleAvatarRequest(
      new Request("https://example.com/api/admin/settings/avatar", {
        method: "POST",
        body: form
      }),
      env
    )

    expect(res?.status).toBe(200)
    const expectedDataUrl = encodeAvifToDataUrl(compressedBytes)
    expect(getSavedAvatarDataUrl()).toBe(expectedDataUrl)
    const body = (await res!.json()) as { avatarUrl: string | null; name: string }
    expect(body.avatarUrl).toBe(expectedDataUrl)
    expect(body.name).toBe("Owner")
  })

  it("rejects unsupported MIME types and oversized files before calling Images", async () => {
    const { binding } = createMockImagesBinding()
    const env = {
      DB: {} as D1Database,
      IMAGES: binding,
      DEV_ADMIN_EMAIL: "admin@lunacal.local"
    } as Env

    const badMimeForm = new FormData()
    badMimeForm.append(
      "file",
      new File([new Uint8Array([1, 2, 3])], "test.svg", { type: "image/svg+xml" })
    )
    const badMimeRes = await handleAvatarRequest(
      new Request("https://example.com/api/admin/settings/avatar", {
        method: "POST",
        body: badMimeForm
      }),
      env
    )
    expect(badMimeRes?.status).toBe(400)
    expect(binding.input).not.toHaveBeenCalled()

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
    expect(binding.input).not.toHaveBeenCalled()
  })
})
