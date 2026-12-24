import type { Context } from 'hono'
import type { schema } from '../db'
import type { Env } from '../env'
import type { AppEnv } from '../module'
import { type Database, type DatabaseConnection, openDatabase } from './database'

export type Role = (typeof schema.role.enumValues)[number]

export interface CurrentUser {
  id: string
  roles: readonly Role[]
  sessionId: string
}

/**
 * Returns null when the request carries no valid sign-in. With `checkSession` it must also read the
 * session from the database, so a session that has just ended is refused at once.
 */
export type Authenticate = (
  c: Context<AppEnv>,
  options: { checkSession: boolean },
) => Promise<CurrentUser | null>

export interface AccessPolicy {
  /** The modules whose paid content the user may open now. */
  openModuleIds(db: Database, userId: string): Promise<ReadonlySet<string>>
}

export interface Message {
  userId: string
  /** The sender finds the text for it in the user's language. */
  template: string
  params?: Record<string, string | number>
}

export interface MessageSender {
  /** Skips users who did not allow messages. Call it through `notify`. */
  send(context: { env: Env; db: Database }, message: Message): Promise<void>
}

/** `public` counts per address, `user` per user, `strict` per user and endpoint. */
export type RateLimitKind = 'public' | 'user' | 'strict'

/** Returns false when the caller is over the limit. */
export type CheckRateLimit = (env: Env, kind: RateLimitKind, key: string) => Promise<boolean>

/** A module replaces a default by listing its own version in `ApiModule.services`. */
export interface CoreServices {
  openDatabase(env: Env): DatabaseConnection
  authenticate: Authenticate
  access: AccessPolicy
  messages: MessageSender
  checkRateLimit: CheckRateLimit
}

const limiters = {
  public: 'PUBLIC_RATE_LIMIT',
  user: 'USER_RATE_LIMIT',
  strict: 'STRICT_RATE_LIMIT',
} as const satisfies Record<RateLimitKind, keyof Env>

/** Safe until the real modules exist: nobody is signed in, nothing is open, nothing is sent. */
export const defaultServices: CoreServices = {
  openDatabase,
  authenticate: async () => null,
  access: { openModuleIds: async () => new Set() },
  messages: { send: async () => {} },
  checkRateLimit: async (env, kind, key) => (await env[limiters[kind]].limit({ key })).success,
}
