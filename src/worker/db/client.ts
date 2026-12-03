import { D1Client } from "@effect/sql-d1"
import { Effect } from "effect"
import * as Reactivity from "effect/reactivity/Reactivity"
import type { SqlError } from "effect/sql/SqlError"
import { InternalError } from "../../shared/errors.ts"
import { WorkerEnv } from "../env.ts"

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`
}

export function withSql<A>(
  fn: (
    sql: D1Client.D1Client & import("effect/sql/SqlClient").SqlClient
  ) => Effect.Effect<A, SqlError>
): Effect.Effect<A, InternalError, WorkerEnv> {
  return Effect.gen(function* () {
    const workerEnv = yield* WorkerEnv
    const env = workerEnv.get()
    return yield* Effect.scoped(
      Effect.gen(function* () {
        const sql = yield* D1Client.make({ db: env.DB })
        return yield* fn(sql)
      })
    ).pipe(
      Effect.provide(Reactivity.layer),
      Effect.catchTag("SqlError", (err) =>
        Effect.fail(
          new InternalError({
            message: `Database error: ${err.message}`
          })
        )
      )
    )
  })
}
