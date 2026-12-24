import { and, eq, inArray, isNotNull, isNull, ne, sql } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { schema } from '../../../db'
import { writeAudit } from '../../operations/audit'
import { contentOf } from '../domain/content'
import { planPublishing } from '../domain/publishing'
import { requireCollection, requireModule, requireTopics } from './checks'
import { loadCurrentVersions, saveDrafts } from './versions'
import { lockAll } from './write'

const { collections, questions, questionSets, questionTags, questionVersions, tags } = schema

type QuestionRow = typeof questions.$inferSelect

const idsOf = (rows: { id: string }[]) => rows.map(({ id }) => id)

async function audit(
  tx: Database,
  action: `question.${string}`,
  questionIds: string[],
  actorId: string,
  details?: Record<string, unknown>,
) {
  for (const entityId of questionIds) {
    await writeAudit(tx, {
      actorId,
      action,
      entityType: 'question',
      entityId,
      reason: null,
      ...(details && { details }),
    })
  }
}

export async function publishQuestions(tx: Database, questionIds: string[], userId: string) {
  const covered = await lockAll(tx, questionIds)
  const versions = await loadCurrentVersions(tx, idsOf(covered))
  const plan = planPublishing(
    covered.flatMap((question) => {
      const current = versions.get(question.id)
      if (!current) return []
      return { ...question, topicModuleId: current.topicModuleId, content: current.version }
    }),
  )

  // A question whose newest version is already published has nothing to publish.
  const drafts = plan.publishIds
    .map((id) => versions.get(id)?.version)
    .filter((version) => version !== undefined)
    .filter((version) => version.publishedAt === null)
  for (const draft of drafts) {
    await tx
      .update(questionVersions)
      .set({ publishedAt: new Date(), publishedBy: userId })
      .where(eq(questionVersions.id, draft.id))
    await tx
      .update(questions)
      .set({ status: 'published', publishedVersionId: draft.id })
      .where(eq(questions.id, draft.questionId))
    await audit(tx, 'question.published', [draft.questionId], userId, { versionId: draft.id })
  }
  return { publishedIds: plan.publishIds, refused: plan.refused }
}

export async function archiveQuestions(tx: Database, questionIds: string[], userId: string) {
  const covered = await lockAll(tx, questionIds)
  const changed = idsOf(covered.filter(({ status }) => status !== 'archived'))
  await tx.update(questions).set({ status: 'archived' }).where(inArray(questions.id, changed))
  await audit(tx, 'question.archived', changed, userId)
  return idsOf(covered)
}

/** A question that was published before it was archived is published again. */
export async function restoreQuestions(tx: Database, questionIds: string[], userId: string) {
  const covered = await lockAll(tx, questionIds)
  const archived = covered.filter(({ status }) => status === 'archived')
  for (const status of ['draft', 'published'] as const) {
    const ids = idsOf(
      archived.filter((row) => (row.publishedVersionId !== null) === (status === 'published')),
    )
    await tx.update(questions).set({ status }).where(inArray(questions.id, ids))
  }
  await audit(tx, 'question.restored', idsOf(archived), userId)
  return idsOf(covered)
}

/**
 * Moves the questions to a topic of another module. A published question gets a new published version
 * with that topic, because the old one must not change. Questions already in the module stay as they
 * are.
 */
export async function moveQuestions(
  tx: Database,
  input: { questionIds: string[]; moduleId: string; topicId: string },
  userId: string,
) {
  const { moduleId, topicId } = input
  await requireModule(tx, moduleId)
  await requireTopics(tx, moduleId, [topicId])
  const covered = await lockAll(tx, input.questionIds)
  const moving = covered.filter((row) => row.moduleId !== moduleId)
  const ids = idsOf(moving)

  // The draft gives its number to the new published version, so it stays the newest.
  await tx
    .update(questionVersions)
    .set({ topicId })
    .where(and(inArray(questionVersions.questionId, ids), isNull(questionVersions.publishedAt)))
  const publishedIds = moving.map((row) => row.publishedVersionId).filter((id) => id !== null)
  const published = await tx
    .select()
    .from(questionVersions)
    .where(inArray(questionVersions.id, publishedIds))
  if (published.length > 0) {
    await tx
      .update(questionVersions)
      .set({ versionNumber: sql`${questionVersions.versionNumber} + 1` })
      .where(
        and(
          inArray(
            questionVersions.questionId,
            published.map((version) => version.questionId),
          ),
          isNull(questionVersions.publishedAt),
        ),
      )
    const versions = published.map((version) => ({
      ...contentOf(version),
      id: crypto.randomUUID(),
      questionId: version.questionId,
      versionNumber: version.versionNumber + 1,
      topicId,
      contentHash: version.contentHash,
      createdBy: userId,
      publishedBy: userId,
      publishedAt: new Date(),
    }))
    await tx.insert(questionVersions).values(versions)
    for (const { id, questionId } of versions) {
      await tx.update(questions).set({ publishedVersionId: id }).where(eq(questions.id, questionId))
    }
  }

  await tx.update(questions).set({ moduleId }).where(inArray(questions.id, ids))
  await tx
    .update(questionSets)
    .set({ moduleId })
    .where(inArray(questionSets.id, setIdsOf(moving)))
  // A collection of the old module cannot hold them any more.
  const foreignCollections = tx
    .select({ id: collections.id })
    .from(collections)
    .where(and(isNotNull(collections.moduleId), ne(collections.moduleId, moduleId)))
  await tx
    .update(questions)
    .set({ collectionId: null })
    .where(and(inArray(questions.id, ids), inArray(questions.collectionId, foreignCollections)))
  await audit(tx, 'question.moved', ids, userId, { moduleId, topicId })
  return idsOf(covered)
}

const setIdsOf = (rows: QuestionRow[]) => [
  ...new Set(rows.map(({ setId }) => setId).filter((id) => id !== null)),
]

/**
 * Copies the newest content, tags and collection into new drafts, in the order given. A set is
 * copied whole, into a new set.
 */
export async function copyQuestions(tx: Database, questionIds: string[], userId: string) {
  const covered = await lockAll(tx, questionIds)
  const versions = await loadCurrentVersions(tx, idsOf(covered))

  const newSetIds = new Map(setIdsOf(covered).map((id) => [id, crypto.randomUUID()]))
  const oldSets = await tx
    .select()
    .from(questionSets)
    .where(inArray(questionSets.id, [...newSetIds.keys()]))
  if (oldSets.length > 0) {
    await tx.insert(questionSets).values(
      oldSets.map(({ id, moduleId, instruction, options }) => ({
        id: newSetIds.get(id),
        moduleId,
        instruction,
        options,
        createdBy: userId,
      })),
    )
  }

  const order = new Map(questionIds.map((id, index) => [id, index]))
  const rank = (row: QuestionRow) => {
    const members = covered.filter(({ id, setId }) =>
      row.setId ? setId === row.setId : id === row.id,
    )
    return Math.min(...members.map(({ id }) => order.get(id) ?? Number.POSITIVE_INFINITY))
  }
  const ranks = new Map(covered.map((row) => [row.id, rank(row)]))
  const copies = covered
    .toSorted(
      (a, b) => (ranks.get(a.id) ?? 0) - (ranks.get(b.id) ?? 0) || a.setPosition - b.setPosition,
    )
    .map((row) => ({ original: row, id: crypto.randomUUID() }))
  await tx.insert(questions).values(
    copies.map(({ original, id }) => ({
      id,
      type: original.type,
      moduleId: original.moduleId,
      collectionId: original.collectionId,
      setId: original.setId && newSetIds.get(original.setId),
      setPosition: original.setPosition,
      createdBy: userId,
    })),
  )
  await saveDrafts(
    tx,
    copies.flatMap(({ original, id }) => {
      const version = versions.get(original.id)?.version
      return version ? { questionId: id, content: version } : []
    }),
    userId,
  )

  const newIds = new Map(copies.map(({ original, id }) => [original.id, id]))
  const oldTags = await tx
    .select()
    .from(questionTags)
    .where(inArray(questionTags.questionId, [...newIds.keys()]))
  const newTags = oldTags.flatMap(({ questionId, tagId }) => {
    const id = newIds.get(questionId)
    return id ? { questionId: id, tagId } : []
  })
  if (newTags.length > 0) await tx.insert(questionTags).values(newTags)
  return idsOf(copies)
}

export async function groupQuestions(
  tx: Database,
  questionIds: string[],
  collectionId: string | null,
) {
  const covered = await lockAll(tx, questionIds)
  if (collectionId) {
    await requireCollection(
      tx,
      collectionId,
      covered.map(({ moduleId }) => moduleId),
    )
  }
  await tx
    .update(questions)
    .set({ collectionId })
    .where(inArray(questions.id, idsOf(covered)))
  return idsOf(covered)
}

/** Adds tags by name, creating the new ones, and removes tags by ID. */
export async function tagQuestions(
  tx: Database,
  input: { questionIds: string[]; add: string[]; remove: string[] },
) {
  const ids = idsOf(await lockAll(tx, input.questionIds))
  if (input.remove.length > 0) {
    await tx
      .delete(questionTags)
      .where(and(inArray(questionTags.questionId, ids), inArray(questionTags.tagId, input.remove)))
  }
  if (input.add.length > 0) {
    const names = [...new Set(input.add)].sort()
    await tx
      .insert(tags)
      .values(names.map((name) => ({ name })))
      .onConflictDoNothing()
    const added = await tx.select({ id: tags.id }).from(tags).where(inArray(tags.name, names))
    await tx
      .insert(questionTags)
      .values(ids.flatMap((questionId) => added.map((tag) => ({ questionId, tagId: tag.id }))))
      .onConflictDoNothing()
  }
  await tx.update(questions).set({ updatedAt: new Date() }).where(inArray(questions.id, ids))
  return ids
}
