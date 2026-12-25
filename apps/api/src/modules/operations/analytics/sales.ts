import type { AnalyticsSales } from '@exam-prep/contracts/analytics'
import { and, count, eq, inArray } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { schema } from '../../../db'
import { periodsOf, shareOf } from '../domain/analytics'
import { during, isStudent } from './shared'

const { accessGrants, accessGrantSource, users } = schema

export async function readSales(db: Database, days: number, now: Date): Promise<AnalyticsSales> {
  const { current } = periodsOf(days, now)
  const isActive = eq(accessGrants.status, 'active')
  // A free promo code and an admin's gift have their own sources, so they are not payments.
  const paid = db
    .select({ userId: accessGrants.userId })
    .from(accessGrants)
    .where(and(isActive, eq(accessGrants.source, 'manual_payment')))
  const joined = and(during(users.createdAt, current), isStudent(db, users.id))
  const [total, converted, opened] = await Promise.all([
    db.$count(users, joined),
    db.$count(users, and(joined, inArray(users.id, paid))),
    db
      .select({ source: accessGrants.source, count: count() })
      .from(accessGrants)
      .where(
        and(isActive, during(accessGrants.grantedAt, current), isStudent(db, accessGrants.userId)),
      )
      .groupBy(accessGrants.source),
  ])
  return {
    conversion: shareOf(converted, total),
    grants: accessGrantSource.enumValues.map((source) => ({
      source,
      count: opened.find((row) => row.source === source)?.count ?? 0,
    })),
  }
}
