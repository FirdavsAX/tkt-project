import { and, eq, inArray, sql } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { schema } from '../../../db'
import { contentHash, contentOf, type QuestionContent, sameContent } from '../domain/content'

const { questions, questionSets, questionVersions, topics } = schema

/** The newest version of a question: its draft if it has one, else the published version. */
export const isCurrentVersion = and(
  eq(questionVersions.questionId, questions.id),
  sql`${questionVersions.versionNumber} = (
    select max(v.version_number) from question_versions v where v.question_id = ${questions.id}
  )`,
)

/**
 * Locks the questions, with the rest of their sets, so that a set never changes in part. IDs that do
 * not exist are left out.
 */
export async function lockWholeSets(tx: Database, questionIds: string[]) {
  const named = await tx
    .select({ id: questions.id, setId: questions.setId })
    .from(questions)
    .where(inArray(questions.id, questionIds))
  const setIds = [...new Set(named.map(({ setId }) => setId).filter((id) => id !== null))]
  // The set comes first, as in `updateSet`, so no question joins it meanwhile.
  await tx
    .select({ id: questionSets.id })
    .from(questionSets)
    .where(inArray(questionSets.id, setIds))
    .orderBy(questionSets.id)
    .for('update')
  const isCovered = sql`(${inArray(questions.id, questionIds)} or ${inArray(questions.setId, setIds)})`
  return tx.select().from(questions).where(isCovered).orderBy(questions.id).for('update')
}

export async function loadCurrentVersions(tx: Database, questionIds: string[]) {
  const rows = await tx
    .select({ version: questionVersions, topicModuleId: topics.moduleId })
    .from(questions)
    .innerJoin(questionVersions, isCurrentVersion)
    .leftJoin(topics, eq(topics.id, questionVersions.topicId))
    .where(inArray(questions.id, questionIds))
  return new Map(rows.map((row) => [row.version.questionId, row]))
}

/**
 * Saves the content as each question's draft and returns the questions that changed. A published
 * version stays as it is: the draft is a new version with the next number.
 */
export async function saveDrafts(
  tx: Database,
  drafts: { questionId: string; content: QuestionContent }[],
  userId: string,
): Promise<string[]> {
  if (drafts.length === 0) return []
  const versions = await loadCurrentVersions(
    tx,
    drafts.map((draft) => draft.questionId),
  )
  const now = new Date()
  const rows = await Promise.all(
    drafts
      .map(({ questionId, content }) => ({
        questionId,
        content: contentOf(content),
        current: versions.get(questionId)?.version,
      }))
      .filter(({ content, current }) => !current || !sameContent(content, current))
      .map(async ({ questionId, content, current }) => {
        const isDraft = current && !current.publishedAt
        return {
          ...content,
          id: isDraft ? current.id : crypto.randomUUID(),
          questionId,
          versionNumber: isDraft ? current.versionNumber : (current?.versionNumber ?? 0) + 1,
          contentHash: await contentHash(content),
          createdBy: userId,
          updatedAt: now,
        }
      }),
  )
  if (rows.length === 0) return []
  await tx
    .insert(questionVersions)
    .values(rows)
    .onConflictDoUpdate({
      target: questionVersions.id,
      set: {
        instruction: sql`excluded.instruction`,
        prompt: sql`excluded.prompt`,
        options: sql`excluded.options`,
        correctOptionKey: sql`excluded.correct_option_key`,
        explanation: sql`excluded.explanation`,
        topicId: sql`excluded.topic_id`,
        difficulty: sql`excluded.difficulty`,
        isOriginal: sql`excluded.is_original`,
        sourceId: sql`excluded.source_id`,
        contentHash: sql`excluded.content_hash`,
        updatedAt: now,
      },
    })
  const changed = rows.map((row) => row.questionId)
  await tx.update(questions).set({ updatedAt: now }).where(inArray(questions.id, changed))
  return changed
}
