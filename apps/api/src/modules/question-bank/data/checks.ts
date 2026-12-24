import { and, eq, inArray } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { schema } from '../../../db'
import { unfit } from './errors'

const { collections, modules, sources, topics } = schema

const distinct = (ids: (string | null)[]) => [...new Set(ids.filter((id) => id !== null))]

export async function requireModule(db: Database, moduleId: string) {
  if ((await db.$count(modules, eq(modules.id, moduleId))) === 0) {
    throw unfit('module_not_found', 'The module does not exist')
  }
}

export async function requireTopics(db: Database, moduleId: string, topicIds: (string | null)[]) {
  const ids = distinct(topicIds)
  if (ids.length === 0) return
  const found = await db.$count(topics, and(inArray(topics.id, ids), eq(topics.moduleId, moduleId)))
  if (found < ids.length) throw unfit('topic_not_in_module', 'The module has no such topic')
}

export async function requireSources(db: Database, sourceIds: (string | null)[]) {
  const ids = distinct(sourceIds)
  if (ids.length === 0) return
  if ((await db.$count(sources, inArray(sources.id, ids))) < ids.length) {
    throw unfit('source_not_found', 'The source does not exist')
  }
}

export async function requireCollection(db: Database, collectionId: string, moduleIds: string[]) {
  // Locked, so the collection is not deleted before the questions join it.
  const [collection] = await db
    .select()
    .from(collections)
    .where(eq(collections.id, collectionId))
    .for('share')
  if (!collection) throw unfit('collection_not_found', 'The collection does not exist')
  if (collection.moduleId && moduleIds.some((id) => id !== collection.moduleId)) {
    throw unfit('collection_not_in_module', 'The collection belongs to another module')
  }
}
