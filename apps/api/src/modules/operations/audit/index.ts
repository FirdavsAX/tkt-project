import type { Database } from '../../../core/database'
import { schema } from '../../../db'

export interface AuditEntry {
  /** Null when the system acted. */
  actorId: string | null
  /** What happened, as `subject.verb`: `access.granted`, `role.revoked`, `lesson.published`. */
  action: `${string}.${string}`
  entityType: string
  entityId: string
  /** Null only when the action does not ask for one. */
  reason: string | null
  /** What changed. IDs and values, no names or Telegram IDs: entries are never deleted. */
  details?: Record<string, unknown>
}

/** Pass the transaction of the audited change, so neither is saved without the other. */
export async function writeAudit(tx: Database, entry: AuditEntry) {
  await tx.insert(schema.auditEntries).values(entry)
}
