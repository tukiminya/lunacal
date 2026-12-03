import { env as workerEnvBindings } from "cloudflare:workers"
import { createApiWebHandler } from "./app.ts"
import { handleAvatarRequest } from "./avatar.ts"
import type { Env } from "./env.ts"

const apiApp = createApiWebHandler(() => workerEnvBindings as unknown as Env)

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname.startsWith("/api/")) {
      const avatarResponse = await handleAvatarRequest(request, env)
      if (avatarResponse) {
        return avatarResponse
      }
      return apiApp.handler(request)
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request)
    }

    return new Response("Not Found", { status: 404 })
  }
} satisfies ExportedHandler<Env>
