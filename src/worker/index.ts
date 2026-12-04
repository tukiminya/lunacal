import { env as workerEnvBindings } from "cloudflare:workers"
import { createApiWebHandler } from "./app.ts"
import { handleAvatarRequest } from "./avatar.ts"
import { handleOgpPageRequest } from "./ogp.ts"

const apiApp = createApiWebHandler(() => workerEnvBindings)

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

    return handleOgpPageRequest(request, env)
  }
} satisfies ExportedHandler<Env>
