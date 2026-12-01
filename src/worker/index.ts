import { env as workerEnvBindings } from "cloudflare:workers"
import { createApiWebHandler } from "./app.ts"
import type { Env } from "./env.ts"

const apiApp = createApiWebHandler(() => workerEnvBindings as unknown as Env)

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname.startsWith("/api/")) {
      return apiApp.handler(request)
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request)
    }

    return new Response("Not Found", { status: 404 })
  }
} satisfies ExportedHandler<Env>
