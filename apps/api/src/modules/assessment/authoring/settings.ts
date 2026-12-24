import {
  type AssessmentDefaults,
  assessmentDefaultsSchema,
} from '@exam-prep/contracts/assessment-authoring'
import { eq } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { schema } from '../../../db'
import initialDefaults from './defaults.json'

const defaultsKey = 'assessment.defaults'

/** The app setting wins over the values the platform starts with. */
export async function readDefaults(db: Database): Promise<AssessmentDefaults> {
  const [row] = await db
    .select({ value: schema.appSettings.value })
    .from(schema.appSettings)
    .where(eq(schema.appSettings.key, defaultsKey))
  if (!row) return initialDefaults
  const parsed = assessmentDefaultsSchema.safeParse(row.value)
  if (!parsed.success) console.error(`The setting ${defaultsKey} is not valid`)
  return parsed.data ?? initialDefaults
}
