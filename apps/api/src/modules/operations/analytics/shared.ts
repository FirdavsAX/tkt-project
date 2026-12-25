import { and, type Column, gt, inArray, lte, notInArray, type SQL } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { schema } from '../../../db'
import type { Period } from '../domain/analytics'

const { userRoles } = schema

export const during = (column: Column, { from, to }: Period): SQL | undefined =>
  and(gt(column, from), lte(column, to))

/** Staff open lessons and tests to check them, which says nothing about students. */
export const isStudent = (db: Database, userId: Column): SQL =>
  notInArray(
    userId,
    db
      .select({ userId: userRoles.userId })
      .from(userRoles)
      .where(inArray(userRoles.role, ['methodist', 'admin'])),
  )
