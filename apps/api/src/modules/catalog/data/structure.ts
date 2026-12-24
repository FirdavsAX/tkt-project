import type { CourseList, Topic } from '@exam-prep/contracts/catalog'
import { asc, eq, type SQL, sql } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { notFound } from '../../../core/errors'
import { schema } from '../../../db'
import { isCompleteOrder } from '../domain/lesson'
import { catalogError, rejectDuplicate } from './errors'

const { courses, modules, topics, lessons } = schema

interface Named {
  slug: string
  title: string
  description: string | null
}

type Changes = { title?: string | undefined; description?: string | null | undefined }

/** Position ties are possible in old data, so the ID keeps the order stable. */
const inOrder = (table: typeof modules | typeof topics | typeof lessons | typeof courses) => [
  asc(table.position),
  asc(table.id),
]

export async function listCourses(
  db: Database,
  openModuleIds: ReadonlySet<string>,
): Promise<CourseList['courses']> {
  const [courseRows, moduleRows] = await Promise.all([
    db
      .select()
      .from(courses)
      .orderBy(...inOrder(courses)),
    db
      .select()
      .from(modules)
      .orderBy(...inOrder(modules)),
  ])
  return courseRows.map(({ id, slug, title, description }) => ({
    id,
    slug,
    title,
    description,
    modules: moduleRows
      .filter((module) => module.courseId === id)
      .map((module) => ({
        id: module.id,
        slug: module.slug,
        title: module.title,
        description: module.description,
        hasAccess: openModuleIds.has(module.id),
      })),
  }))
}

export async function findModule(db: Database, moduleId: string) {
  const [module] = await db.select().from(modules).where(eq(modules.id, moduleId))
  if (!module) throw notFound()
  return module
}

/** Holds back other changes to the module's lists, so positions stay consistent. */
export async function lockModule(tx: Database, moduleId: string) {
  const [module] = await tx
    .select({ id: modules.id })
    .from(modules)
    .where(eq(modules.id, moduleId))
    .for('update')
  if (!module) throw notFound()
}

async function lockCourse(tx: Database, courseId: string) {
  const [course] = await tx
    .select({ id: courses.id })
    .from(courses)
    .where(eq(courses.id, courseId))
    .for('update')
  if (!course) throw notFound()
}

export async function nextPosition(
  tx: Database,
  table: typeof modules | typeof topics | typeof lessons | typeof courses,
  where?: SQL,
) {
  const [row] = await tx
    .select({ next: sql<number>`coalesce(max(${table.position}) + 1, 0)`.mapWith(Number) })
    .from(table)
    .where(where)
  return row?.next ?? 0
}

function requireRow<T>(rows: T[]): T {
  const [row] = rows
  if (!row) throw notFound()
  return row
}

const slugTaken = 'The slug is already used'

export async function createCourse(db: Database, input: Named) {
  const position = await nextPosition(db, courses)
  const query = db
    .insert(courses)
    .values({ ...input, position })
    .returning({ id: courses.id })
  return requireRow(await rejectDuplicate(query, 'slug_taken', slugTaken))
}

export async function updateCourse(db: Database, courseId: string, changes: Changes) {
  const rows = await db
    .update(courses)
    // Set here too, so a request without changes is still a valid statement.
    .set({ ...changes, updatedAt: new Date() })
    .where(eq(courses.id, courseId))
    .returning({ id: courses.id })
  requireRow(rows)
}

export async function createModule(db: Database, courseId: string, input: Named) {
  return db.transaction(async (tx) => {
    await lockCourse(tx, courseId)
    const position = await nextPosition(tx, modules, eq(modules.courseId, courseId))
    const query = tx
      .insert(modules)
      .values({ ...input, courseId, position })
      .returning({ id: modules.id })
    return requireRow(await rejectDuplicate(query, 'slug_taken', slugTaken))
  })
}

export async function updateModule(db: Database, moduleId: string, changes: Changes) {
  const rows = await db
    .update(modules)
    .set({ ...changes, updatedAt: new Date() })
    .where(eq(modules.id, moduleId))
    .returning({ id: modules.id })
  requireRow(rows)
}

export async function listTopics(db: Database, moduleId: string): Promise<Topic[]> {
  return db
    .select({ id: topics.id, title: topics.title })
    .from(topics)
    .where(eq(topics.moduleId, moduleId))
    .orderBy(...inOrder(topics))
}

const topicTaken = 'The module already has this topic'

export async function createTopic(db: Database, moduleId: string, title: string) {
  return db.transaction(async (tx) => {
    await lockModule(tx, moduleId)
    const position = await nextPosition(tx, topics, eq(topics.moduleId, moduleId))
    const query = tx
      .insert(topics)
      .values({ moduleId, title, position })
      .returning({ id: topics.id })
    return requireRow(await rejectDuplicate(query, 'topic_title_taken', topicTaken))
  })
}

export async function renameTopic(db: Database, topicId: string, title: string) {
  const query = db
    .update(topics)
    .set({ title })
    .where(eq(topics.id, topicId))
    .returning({ id: topics.id })
  requireRow(await rejectDuplicate(query, 'topic_title_taken', topicTaken))
}

/** One statement for the whole list. */
async function saveOrder(
  tx: Database,
  table: typeof modules | typeof topics | typeof lessons,
  parent: SQL,
  ids: string[],
) {
  const current = await tx.select({ id: table.id }).from(table).where(parent)
  if (
    !isCompleteOrder(
      current.map((row) => row.id),
      ids,
    )
  ) {
    throw catalogError(409, 'order_outdated', 'The list has changed')
  }
  const list = sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `,
  )
  await tx
    .update(table)
    .set({ position: sql`array_position(array[${list}]::uuid[], ${table.id}) - 1` })
    .where(parent)
}

export const orderModules = (db: Database, courseId: string, ids: string[]) =>
  db.transaction(async (tx) => {
    await lockCourse(tx, courseId)
    await saveOrder(tx, modules, eq(modules.courseId, courseId), ids)
  })

export const orderTopics = (db: Database, moduleId: string, ids: string[]) =>
  db.transaction(async (tx) => {
    await lockModule(tx, moduleId)
    await saveOrder(tx, topics, eq(topics.moduleId, moduleId), ids)
  })

export const orderLessons = (db: Database, moduleId: string, ids: string[]) =>
  db.transaction(async (tx) => {
    await lockModule(tx, moduleId)
    await saveOrder(tx, lessons, eq(lessons.moduleId, moduleId), ids)
  })
