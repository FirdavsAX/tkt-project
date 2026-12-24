import type { Context } from 'hono'
import type { AppEnv } from '../module'
import { accessRequired, notFound, unauthenticated } from './errors'
import type { CurrentUser } from './services'

/** The signed-in user. Always present on a route whose `auth` is not `public`. */
export function currentUser(c: Context<AppEnv>): CurrentUser {
  if (!c.var.user) throw unauthenticated()
  return c.var.user
}

/** Answers "not found" to anyone but the owner, so nobody learns that the row exists. */
export function requireOwner(c: Context<AppEnv>, ownerId: string | null | undefined) {
  if (currentUser(c).id !== ownerId) throw notFound()
}

/** For paid content. Lesson videos are free and never call this. */
export async function requireModuleAccess(c: Context<AppEnv>, moduleId: string) {
  const open = await c.var.services.access.openModuleIds(c.var.db, currentUser(c).id)
  if (!open.has(moduleId)) throw accessRequired()
}
