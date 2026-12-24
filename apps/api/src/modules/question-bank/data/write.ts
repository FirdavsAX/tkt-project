import type {
  CreateQuestion,
  CreateQuestionSet,
  EditQuestions,
  UpdateQuestion,
  UpdateQuestionSet,
} from '@exam-prep/contracts/question-bank'
import { and, eq, inArray, isNull } from 'drizzle-orm'
import { DrizzleQueryError } from 'drizzle-orm/errors'
import type { Database } from '../../../core/database'
import { notFound } from '../../../core/errors'
import { schema } from '../../../db'
import type { QuestionContent } from '../domain/content'
import { requireModule, requireSources, requireTopics } from './checks'
import { conflict, unfit } from './errors'
import { loadCurrentVersions, lockWholeSets, saveDrafts } from './versions'

const { questions, questionSets, questionVersions } = schema

/** Import passes its batch. */
interface CreateOptions {
  userId: string
  importBatchId?: string
}

async function requireContent(
  tx: Database,
  moduleId: string,
  contents: { topicId: string | null; sourceId: string | null }[],
) {
  await requireTopics(
    tx,
    moduleId,
    contents.map((content) => content.topicId),
  )
  await requireSources(
    tx,
    contents.map((content) => content.sourceId),
  )
}

/** Saves multiple choice questions of one module as drafts and returns their IDs in order. */
export async function createQuestions(
  tx: Database,
  moduleId: string,
  contents: Omit<CreateQuestion, 'moduleId'>[],
  { userId, importBatchId }: CreateOptions,
) {
  await requireModule(tx, moduleId)
  await requireContent(tx, moduleId, contents)
  const drafts = contents.map((content) => ({ questionId: crypto.randomUUID(), content }))
  await tx.insert(questions).values(
    drafts.map(({ questionId }) => ({
      id: questionId,
      type: 'multiple_choice' as const,
      moduleId,
      importBatchId,
      createdBy: userId,
    })),
  )
  await saveDrafts(tx, drafts, userId)
  return drafts.map(({ questionId }) => questionId)
}

export async function createSet(
  tx: Database,
  { moduleId, instruction, options, questions: items }: CreateQuestionSet,
  { userId, importBatchId }: CreateOptions,
) {
  await requireModule(tx, moduleId)
  await requireContent(tx, moduleId, items)
  const setId = crypto.randomUUID()
  await tx
    .insert(questionSets)
    .values({ id: setId, moduleId, instruction, options, createdBy: userId })
  const drafts = items.map((item) => ({
    questionId: crypto.randomUUID(),
    content: { ...item, instruction, options },
  }))
  await tx.insert(questions).values(
    drafts.map(({ questionId }, setPosition) => ({
      id: questionId,
      type: 'matching' as const,
      moduleId,
      setId,
      setPosition,
      importBatchId,
      createdBy: userId,
    })),
  )
  await saveDrafts(tx, drafts, userId)
  return setId
}

export async function updateQuestion(
  tx: Database,
  questionId: string,
  content: UpdateQuestion,
  userId: string,
) {
  const [question] = await tx
    .select()
    .from(questions)
    .where(eq(questions.id, questionId))
    .for('update')
  if (!question) throw notFound()
  if (question.setId) throw conflict('question_in_set', 'Change the whole set instead')
  requireNotArchived([question])
  await requireContent(tx, question.moduleId, [content])
  await saveDrafts(tx, [{ questionId, content }], userId)
}

export async function updateSet(
  tx: Database,
  setId: string,
  { instruction, options, questions: items }: UpdateQuestionSet,
  userId: string,
) {
  const [set] = await tx.select().from(questionSets).where(eq(questionSets.id, setId)).for('update')
  if (!set) throw notFound()
  const existing = await tx
    .select()
    .from(questions)
    .where(eq(questions.setId, setId))
    .orderBy(questions.id)
    .for('update')
  requireNotArchived(existing)

  const existingIds = new Set(existing.map(({ id }) => id))
  const keptIds = items.map(({ id }) => id).filter((id) => id !== undefined)
  if (new Set(keptIds).size < keptIds.length || keptIds.some((id) => !existingIds.has(id))) {
    throw notFound()
  }
  await requireContent(tx, set.moduleId, items)
  await deleteDrafts(
    tx,
    existing.filter(({ id }) => !keptIds.includes(id)),
  )

  await tx.update(questionSets).set({ instruction, options }).where(eq(questionSets.id, setId))
  const placed = items.map(({ id, ...item }, setPosition) => ({
    questionId: id ?? crypto.randomUUID(),
    isNew: id === undefined,
    setPosition,
    content: { ...item, instruction, options },
  }))
  const added = placed.filter(({ isNew }) => isNew)
  if (added.length > 0) {
    await tx.insert(questions).values(
      added.map(({ questionId, setPosition }) => ({
        id: questionId,
        type: 'matching' as const,
        moduleId: set.moduleId,
        // The set is grouped as one.
        collectionId: existing[0]?.collectionId ?? null,
        setId,
        setPosition,
        createdBy: userId,
      })),
    )
  }
  const positions = new Map(existing.map(({ id, setPosition }) => [id, setPosition]))
  for (const { questionId, isNew, setPosition } of placed) {
    if (isNew || positions.get(questionId) === setPosition) continue
    await tx.update(questions).set({ setPosition }).where(eq(questions.id, questionId))
  }
  await saveDrafts(tx, placed, userId)
}

/** Changes the same fields of many questions. Published ones get a new draft. */
export async function editQuestions(
  tx: Database,
  { questionIds, changes }: EditQuestions,
  userId: string,
) {
  const covered = await lockAll(tx, questionIds)
  requireNotArchived(covered)
  if (changes.topicId) {
    const moduleIds = new Set(covered.map(({ moduleId }) => moduleId))
    if (moduleIds.size > 1) {
      throw unfit('topic_not_in_module', 'The questions belong to different modules')
    }
    for (const moduleId of moduleIds) await requireTopics(tx, moduleId, [changes.topicId])
  }
  if (changes.sourceId) await requireSources(tx, [changes.sourceId])

  const ids = covered.map(({ id }) => id)
  const versions = await loadCurrentVersions(tx, ids)
  const drafts = [...versions].map(([questionId, { version }]) => ({
    questionId,
    // A field that was not sent is absent, never undefined.
    content: { ...version, ...(changes as Partial<QuestionContent>) },
  }))
  await saveDrafts(tx, drafts, userId)
  return ids
}

/** Like `lockWholeSets`, but every named question must exist. */
export async function lockAll(tx: Database, questionIds: string[]) {
  const covered = await lockWholeSets(tx, questionIds)
  const found = new Set(covered.map(({ id }) => id))
  if (questionIds.some((id) => !found.has(id))) throw notFound()
  return covered
}

function requireNotArchived(rows: { status: string }[]) {
  if (rows.some(({ status }) => status === 'archived')) {
    throw conflict('question_archived', 'Restore the question first')
  }
}

const FOREIGN_KEY_VIOLATION = '23503'

/** A question that has been published is only ever archived, together with its set. */
async function deleteDrafts(
  tx: Database,
  rows: { id: string; publishedVersionId: string | null }[],
) {
  if (rows.length === 0) return
  if (rows.some(({ publishedVersionId }) => publishedVersionId !== null)) {
    throw conflict('set_question_published', 'A published question stays in its set')
  }
  const ids = rows.map(({ id }) => id)
  try {
    await tx
      .delete(questionVersions)
      .where(and(inArray(questionVersions.questionId, ids), isNull(questionVersions.publishedAt)))
    await tx.delete(questions).where(inArray(questions.id, ids))
  } catch (error) {
    const cause = error instanceof DrizzleQueryError ? error.cause : undefined
    if ((cause as { code?: string } | undefined)?.code !== FOREIGN_KEY_VIOLATION) throw error
    throw conflict('question_in_use', 'The question is used in a test or a card')
  }
}
