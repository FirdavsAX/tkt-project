import type { Database } from '../../../core/database'
import { schema } from '../../../db'

/** Every event and its properties. Only IDs and values, never personal data. */
export interface AnalyticsEvents {
  signed_up: Record<string, never>
  session_started: Record<string, never>
  lesson_opened: { lessonId: string; moduleId: string }
  lesson_completed: { lessonId: string; moduleId: string }
  attempt_started: { attemptId: string; moduleId: string }
  attempt_submitted: { attemptId: string; moduleId: string }
  purchase_requested: { productId: string }
  access_opened: { productId: string }
}

/**
 * Saves one event for the dashboard. Call it inside `afterResponse`, so a lost event never fails the
 * request.
 */
export async function recordEvent<Name extends keyof AnalyticsEvents>(
  db: Database,
  event: { name: Name; userId: string | null; properties: AnalyticsEvents[Name] },
) {
  await db.insert(schema.analyticsEvents).values(event)
}
