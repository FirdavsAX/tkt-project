import type { CreateSource } from '@exam-prep/contracts/question-bank'
import { asc, count, eq, sql } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { notFound } from '../../../core/errors'
import { schema } from '../../../db'
import { requireModule } from './checks'

const { collections, questions, questionTags, sources, tags } = schema

const sourceFields = {
  id: sources.id,
  title: sources.title,
  author: sources.author,
  url: sources.url,
}
const collectionFields = {
  id: collections.id,
  moduleId: collections.moduleId,
  name: collections.name,
}

function only<T>([row]: T[]): T {
  if (!row) throw notFound()
  return row
}

export const listSources = (db: Database) =>
  db
    .select(sourceFields)
    .from(sources)
    .orderBy(sql`coalesce(${sources.title}, ${sources.author})`, sources.id)

export const createSource = async (db: Database, source: CreateSource) =>
  only(await db.insert(sources).values(source).returning(sourceFields))

export const listTags = (db: Database) =>
  db
    .select({ id: tags.id, name: tags.name, questionCount: count() })
    .from(tags)
    .innerJoin(questionTags, eq(questionTags.tagId, tags.id))
    .groupBy(tags.id)
    .orderBy(asc(tags.name))

export const listCollections = (db: Database) =>
  db.select(collectionFields).from(collections).orderBy(collections.name, collections.id)

export async function createCollection(
  db: Database,
  collection: { name: string; moduleId: string | null },
) {
  if (collection.moduleId) await requireModule(db, collection.moduleId)
  return only(await db.insert(collections).values(collection).returning(collectionFields))
}

export const renameCollection = async (db: Database, id: string, name: string) =>
  only(
    await db
      .update(collections)
      .set({ name })
      .where(eq(collections.id, id))
      .returning(collectionFields),
  )

/** The questions stay, without a collection. */
export async function deleteCollection(tx: Database, id: string) {
  only(await tx.select().from(collections).where(eq(collections.id, id)).for('update'))
  await tx.update(questions).set({ collectionId: null }).where(eq(questions.collectionId, id))
  await tx.delete(collections).where(eq(collections.id, id))
}
