import { idempotencyHeadersSchema } from '@exam-prep/contracts/common'
import { and, eq, lt, sql } from 'drizzle-orm'
import type { Context } from 'hono'
import { schema } from '../db'
import type { AppEnv } from '../module'
import type { Database } from './database'
import { AppError } from './errors'
import { currentUser } from './guards'

const { idempotencyKeys } = schema

export interface StoredResponse<Status extends number, Body> {
  status: Status
  body: Body
}

async function hashRequest(c: Context<AppEnv>) {
  const { pathname, search } = new URL(c.req.url)
  const content = [c.req.method, pathname + search, await c.req.text()].join('\n')
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(content))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * Runs `work` once per user, operation and `Idempotency-Key`. A repeated request gets the first
 * response, and one that arrives meanwhile waits for it. The key is saved in the same transaction
 * as the work, so `work` must use the `tx` it receives. To refuse, throw: nothing is saved then and
 * the client may retry with the same key.
 */
export async function runOnce<const Status extends number, Body>(
  c: Context<AppEnv>,
  /** Stable name such as `commerce.create_request`. */
  operation: string,
  work: (tx: Database) => Promise<StoredResponse<Status, Body>>,
): Promise<StoredResponse<Status, Body>> {
  const header = idempotencyHeadersSchema.shape['idempotency-key'].safeParse(
    c.req.header('idempotency-key'),
  )
  if (!header.success) {
    throw new AppError(400, 'idempotency_key_required', 'Send an Idempotency-Key header')
  }
  const id = { userId: currentUser(c).id, operation, key: header.data }
  const requestHash = await hashRequest(c)
  const isThisKey = and(
    eq(idempotencyKeys.userId, id.userId),
    eq(idempotencyKeys.operation, id.operation),
    eq(idempotencyKeys.key, id.key),
  )

  return c.var.db.transaction(async (tx) => {
    const fresh = {
      requestHash,
      responseStatus: null,
      responseBody: null,
      createdAt: sql`now()`,
      expiresAt: sql`now() + interval '1 day'`,
    }
    // Waits while another transaction holds the same key. Only an expired key is taken over.
    const claimed = await tx
      .insert(idempotencyKeys)
      .values({ ...id, ...fresh })
      .onConflictDoUpdate({
        target: [idempotencyKeys.userId, idempotencyKeys.operation, idempotencyKeys.key],
        set: fresh,
        setWhere: lt(idempotencyKeys.expiresAt, sql`now()`),
      })
      .returning({ key: idempotencyKeys.key })

    if (claimed.length === 0) {
      const [stored] = await tx.select().from(idempotencyKeys).where(isThisKey)
      if (stored?.requestHash !== requestHash) {
        throw new AppError(422, 'idempotency_key_reused', 'The key belongs to another request')
      }
      return { status: stored.responseStatus as Status, body: stored.responseBody as Body }
    }

    const response = await work(tx)
    await tx
      .update(idempotencyKeys)
      .set({ responseStatus: response.status, responseBody: response.body })
      .where(isThisKey)
    return response
  })
}

export async function deleteExpiredKeys(db: Database) {
  await db.delete(idempotencyKeys).where(lt(idempotencyKeys.expiresAt, sql`now()`))
}
