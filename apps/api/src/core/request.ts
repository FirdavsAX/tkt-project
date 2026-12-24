import type { Context, MiddlewareHandler } from 'hono'
import type { AppEnv } from '../module'
import { logError } from './error-handler'
import type { CoreServices, CurrentUser, Message } from './services'

export interface CoreVariables {
  db: ReturnType<CoreServices['openDatabase']>['db']
  services: CoreServices
  /** Read it with `currentUser(c)`. */
  user: CurrentUser | null
  afterResponse: (() => Promise<unknown>)[]
}

function waitUntil(c: Context<AppEnv>, work: Promise<unknown>) {
  try {
    c.executionCtx.waitUntil(work)
  } catch {
    // Tests have no execution context, so they wait for the work instead.
    return work
  }
}

/** Gives the request its database connection and services, then runs the work left for the end. */
export function coreMiddleware(services: CoreServices): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const connection = services.openDatabase(c.env)
    const tasks: CoreVariables['afterResponse'] = []
    c.set('db', connection.db)
    c.set('services', services)
    c.set('user', null)
    c.set('afterResponse', tasks)

    const finish = async (failed: boolean) => {
      if (!failed) {
        const results = await Promise.allSettled(tasks.map(async (task) => task()))
        for (const result of results) {
          if (result.status === 'rejected') logError('Background work failed:', result.reason)
        }
      }
      await connection.close()
    }

    await next()
    await waitUntil(c, finish(c.error !== undefined))
  }
}

/**
 * Runs `task` once the response is ready, without delaying it. A failing task never fails the
 * request, and nothing runs when the request itself failed.
 */
export function afterResponse(c: Context<AppEnv>, task: () => Promise<unknown>) {
  c.var.afterResponse.push(task)
}

/** Sends a message after the response. The main action succeeds even if sending fails. */
export function notify(c: Context<AppEnv>, message: Message) {
  const { db, services } = c.var
  afterResponse(c, () => services.messages.send({ env: c.env, db }, message))
}
