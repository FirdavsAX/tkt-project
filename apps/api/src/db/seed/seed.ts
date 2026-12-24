import { eq } from 'drizzle-orm'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import type * as schema from '../schema'
import { courses, modules } from '../schema'
import seedCourses from './courses.json'

type Database = PgDatabase<PgQueryResultHKT, typeof schema>

/** Safe to run again: existing courses and modules keep what staff changed. */
export async function seed(db: Database): Promise<void> {
  await db.transaction(async (tx) => {
    for (const [coursePosition, course] of seedCourses.entries()) {
      const { slug, title } = course
      await tx
        .insert(courses)
        .values({ slug, title, position: coursePosition })
        .onConflictDoNothing({ target: courses.slug })
      const [saved] = await tx
        .select({ id: courses.id })
        .from(courses)
        .where(eq(courses.slug, slug))
      if (!saved) throw new Error(`Course ${slug} was not saved`)
      await tx
        .insert(modules)
        .values(course.modules.map((m, position) => ({ ...m, courseId: saved.id, position })))
        .onConflictDoNothing({ target: [modules.courseId, modules.slug] })
    }
  })
}
