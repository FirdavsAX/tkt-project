import { z } from 'zod'

export const auditEntrySchema = z.object({
  id: z.int(),
  /** Null when the system acted. The name is null after the account is deleted. */
  actor: z.object({ id: z.uuid(), name: z.string().nullable() }).nullable(),
  /** `subject.verb`, such as `access.granted`. */
  action: z.string(),
  entityType: z.string(),
  entityId: z.string(),
  reason: z.string().nullable(),
  details: z.record(z.string(), z.unknown()),
  createdAt: z.iso.datetime(),
})
export type AuditEntry = z.infer<typeof auditEntrySchema>

export const auditLogQuerySchema = z.object({
  actorId: z.uuid().optional(),
  action: z.string().min(1).max(100).optional(),
  entityType: z.string().min(1).max(100).optional(),
  entityId: z.string().min(1).max(200).optional(),
  /** `nextCursor` of the previous page. */
  cursor: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

/** Newest first. */
export const auditLogSchema = z.object({
  items: z.array(auditEntrySchema),
  nextCursor: z.int().nullable(),
})
