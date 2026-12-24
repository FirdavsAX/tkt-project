import { randomUUID } from 'node:crypto'
import { createApp } from '../app'
import { schema } from '../db'
import type { Env } from '../env'
import type { ApiModule } from '../module'
import type { Database } from './database'
import type { CoreServices, CurrentUser, Role } from './services'

const userHeader = 'x-test-user'

/** Saves a user with the given roles. Pass it to `request` to act as them. */
export async function createTestUser(db: Database, ...roles: Role[]): Promise<CurrentUser> {
  const [user] = await db.insert(schema.users).values({}).returning()
  if (!user) throw new Error('The test user was not saved')
  if (roles.length > 0) {
    await db.insert(schema.userRoles).values(roles.map((role) => ({ userId: user.id, role })))
  }
  return { id: user.id, roles, sessionId: randomUUID() }
}

interface TestRequest {
  method?: string
  /** Nobody is signed in without it. */
  user?: CurrentUser
  json?: unknown
  headers?: Record<string, string>
}

/**
 * The real app on a test database (`createTestDatabase`). Sign-in is replaced by `user`, limits are
 * off and no message leaves. `services` replaces anything else, `modules` replaces the real modules.
 */
export function createTestApp(options: {
  db: Database
  services?: Partial<CoreServices>
  modules?: ApiModule[]
}) {
  const app = createApp({
    ...(options.modules && { modules: options.modules }),
    services: {
      openDatabase: () => ({ db: options.db, close: async () => {} }),
      authenticate: async (c) => JSON.parse(c.req.header(userHeader) ?? 'null'),
      checkRateLimit: async () => true,
      messages: { send: async () => {} },
      ...options.services,
    },
  })
  return {
    app,
    async request(path: string, { method, user, json, headers }: TestRequest = {}) {
      return app.request(
        path,
        {
          method: method ?? (json === undefined ? 'GET' : 'POST'),
          headers: {
            ...(json !== undefined && { 'content-type': 'application/json' }),
            ...(user && { [userHeader]: JSON.stringify(user) }),
            ...headers,
          },
          ...(json !== undefined && { body: JSON.stringify(json) }),
        },
        {} as Env,
      )
    },
  }
}
