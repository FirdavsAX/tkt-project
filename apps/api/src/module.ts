import { OpenAPIHono } from '@hono/zod-openapi'
import type { Env } from './env'

export type AppEnv = { Bindings: Env }

export interface ScheduledJob {
  name: string
  /** Called once an hour with the trigger's scheduled time. */
  isDue(scheduledAt: Date): boolean
  run(env: Env, scheduledAt: Date): Promise<void>
}

export interface ApiModule {
  /** Also the path prefix: `/v1/<name>`. */
  name: string
  routes: OpenAPIHono<AppEnv>
  jobs: ScheduledJob[]
}

/** Creates a router whose failed validation uses the shared error shape. */
export function createRouter() {
  return new OpenAPIHono<AppEnv>({
    defaultHook: (result, c) => {
      if (!result.success) {
        return c.json({ error: { code: 'invalid_request', message: 'Invalid request' } }, 400)
      }
    },
  })
}
