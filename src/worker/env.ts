import { Context, Layer } from "effect"

export interface Env {
  readonly DB: D1Database
  readonly OAUTH_KV?: KVNamespace
  readonly AVATARS_BUCKET?: R2Bucket
  readonly IMAGES?: ImagesBinding
  readonly AI?: Ai
  readonly CF_ACCESS_TEAM_DOMAIN?: string
  readonly CF_ACCESS_AUD?: string
  readonly CF_ACCESS_ALLOWED_EMAILS?: string
  readonly DEV_ADMIN_EMAIL?: string
  readonly GOOGLE_CLIENT_ID?: string
  readonly GOOGLE_CLIENT_SECRET?: string
  readonly GOOGLE_OAUTH_REDIRECT_URI?: string
  readonly ASSETS?: Fetcher
}

export class WorkerEnv extends Context.Service<
  WorkerEnv,
  { readonly get: () => Env }
>()("lunacal/WorkerEnv") {}

export const makeWorkerEnvLayer = (get: () => Env) =>
  Layer.succeed(WorkerEnv, { get })

/**
 * Uses Vite's compile-time environment flags (`import.meta.env.DEV` / `MODE`).
 * In `vite dev` this evaluates to `true`; in production `vite build` it is statically `false`.
 */
export function isViteDevelopment(): boolean {
  return Boolean(import.meta.env?.DEV) || import.meta.env?.MODE === "development"
}
