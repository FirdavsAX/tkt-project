import { errorResponseSchema } from '@exam-prep/contracts/common'
import { createRoute, type RouteConfig } from '@hono/zod-openapi'
import type { MiddlewareHandler } from 'hono'
import { routePath } from 'hono/route'
import type { AppEnv } from '../module'
import { forbidden, rateLimited, unauthenticated } from './errors'
import type { RateLimitKind, Role } from './services'

interface SignedInRules {
  /** `user` is anyone signed in. A list needs at least one of its roles. */
  auth: 'user' | readonly [Role, ...Role[]]
  /** Also reads the session from the database: starting and submitting a test, every Studio change. */
  checkSession?: boolean
  /** A much lower limit, for actions worth guessing or repeating, such as promo codes. */
  strictLimit?: boolean
}

export type RouteRules = { auth: 'public' } | SignedInRules

type RouteDefinition<P extends string> = Omit<
  RouteConfig,
  'path' | 'middleware' | 'security' | 'hide'
> & { path: P }

export const sessionSecurity = 'session'

function guard(rules: RouteRules): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const { services } = c.var
    // The full pattern, so modules with the same path do not share a count.
    const operation = `${c.req.method} ${routePath(c)}`
    const limit = async (kind: RateLimitKind, key: string) => {
      if (!(await services.checkRateLimit(c.env, kind, key))) throw rateLimited()
    }

    if (rules.auth === 'public') {
      await limit('public', `${operation}:${c.req.header('cf-connecting-ip') ?? 'unknown'}`)
      return next()
    }

    const user = await services.authenticate(c, { checkSession: rules.checkSession ?? false })
    if (!user) throw unauthenticated()
    await limit('user', user.id)
    if (rules.auth !== 'user' && !rules.auth.some((role) => user.roles.includes(role))) {
      throw forbidden()
    }
    if (rules.strictLimit) await limit('strict', `${operation}:${user.id}`)
    c.set('user', user)
    return next()
  }
}

/**
 * Defines every endpoint of a module. The rules are checked before the input is validated, and the
 * OpenAPI file shows them. `app.test.ts` fails for a route defined any other way.
 */
export function apiRoute<P extends string, R extends RouteDefinition<P>>(
  rules: RouteRules,
  definition: R & { path: P },
) {
  const route = {
    ...definition,
    middleware: guard(rules),
    security: rules.auth === 'public' ? [] : [{ [sessionSecurity]: [] }],
    responses: {
      ...definition.responses,
      default: {
        description: 'The request failed',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  }
  // The handler keeps the definition's own response types: errors are thrown, not returned.
  return createRoute(route as unknown as R & { path: P })
}
