import { auditLogQuerySchema, auditLogSchema } from '@exam-prep/contracts/audit-log'
import { and, desc, eq, lt } from 'drizzle-orm'
import { apiRoute } from '../../../core/route'
import { schema } from '../../../db'
import { createRouter } from '../../../module'

const { auditEntries, users } = schema

/** Read only. Entries are written by `writeAudit`, and the database refuses to change them. */
export const auditLogRoutes = createRouter()

auditLogRoutes.openapi(
  apiRoute(
    { auth: ['admin'], checkSession: true },
    {
      method: 'get',
      path: '/audit-log',
      request: { query: auditLogQuerySchema },
      responses: {
        200: {
          description: 'Entries, newest first',
          content: { 'application/json': { schema: auditLogSchema } },
        },
      },
    },
  ),
  async (c) => {
    const { actorId, action, entityType, entityId, cursor, limit } = c.req.valid('query')
    const rows = await c.var.db
      .select({ entry: auditEntries, actorName: users.displayName })
      .from(auditEntries)
      .leftJoin(users, eq(users.id, auditEntries.actorId))
      .where(
        and(
          actorId ? eq(auditEntries.actorId, actorId) : undefined,
          action ? eq(auditEntries.action, action) : undefined,
          entityType ? eq(auditEntries.entityType, entityType) : undefined,
          entityId ? eq(auditEntries.entityId, entityId) : undefined,
          cursor ? lt(auditEntries.id, cursor) : undefined,
        ),
      )
      .orderBy(desc(auditEntries.id))
      .limit(limit + 1)
    const items = rows.slice(0, limit).map(({ entry, actorName }) => {
      const { actorId: actor, createdAt, ...rest } = entry
      return {
        ...rest,
        actor: actor === null ? null : { id: actor, name: actorName },
        createdAt: createdAt.toISOString(),
      }
    })
    return c.json(
      { items, nextCursor: rows.length > limit ? (items.at(-1)?.id ?? null) : null },
      200,
    )
  },
)
