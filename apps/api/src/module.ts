import { OpenAPIHono } from '@hono/zod-openapi'
import type { CoreVariables } from './core/request'
import type { CoreServices } from './core/services'
import type { Env } from './env'

export type AppEnv = { Bindings: Env; Variables: CoreVariables }

export interface ScheduledJob {
  name: string
  /** Called once an hour with the trigger's scheduled time. */
  isDue(scheduledAt: Date): boolean
  run(env: Env, scheduledAt: Date): Promise<void>
}

export interface ApiModule {
  /** Also the path prefix: `/v1/<name>`. */
  name: string
  /** Endpoints are defined with `apiRoute` from `core/route`. */
  routes: OpenAPIHono<AppEnv>
  jobs: ScheduledJob[]
  /** Real versions of core services this module owns, such as sign-in or the access check. */
  services?: Partial<CoreServices>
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
