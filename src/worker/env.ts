import { Context, Layer } from "effect"

export class WorkerEnv extends Context.Service<
  WorkerEnv,
  { readonly get: () => Env }
>()("lunacal/WorkerEnv") {}

export const makeWorkerEnvLayer = (get: () => Env) =>
  Layer.succeed(WorkerEnv, { get })

export function readEnvString(value: string | undefined): string {
  return (value ?? "").trim()
}

/**
 * Uses Vite's compile-time environment flags (`import.meta.env.DEV` / `MODE`).
 * In `vite dev` this evaluates to `true`; in production `vite build` it is statically `false`.
 */
export function isViteDevelopment(): boolean {
  return Boolean(import.meta.env?.DEV) || import.meta.env?.MODE === "development"
}
