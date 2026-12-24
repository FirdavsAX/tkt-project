import type {
  Question,
  QuestionDetail,
  QuestionListQuery,
  QuestionSet,
  QuestionVersion,
} from '@exam-prep/contracts/question-bank'
import { and, asc, count, desc, eq, inArray, ne, or, type SQL, sql } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { notFound } from '../../../core/errors'
import { schema } from '../../../db'
import { isCurrentVersion } from './versions'

const { questions, questionSets, questionTags, questionVersions, sources, tags } = schema

type VersionRow = typeof questionVersions.$inferSelect
type SourceRow = typeof sources.$inferSelect

const toVersion = (version: VersionRow, source: SourceRow | null): QuestionVersion => ({
  id: version.id,
  versionNumber: version.versionNumber,
  instruction: version.instruction,
  prompt: version.prompt,
  options: version.options,
  correctOptionKey: version.correctOptionKey,
  explanation: version.explanation,
  topicId: version.topicId,
  difficulty: version.difficulty,
  isOriginal: version.isOriginal,
  source: source && {
    id: source.id,
    title: source.title,
    author: source.author,
    url: source.url,
  },
  publishedAt: version.publishedAt?.toISOString() ?? null,
})

const selectQuestions = (db: Database) =>
  db
    .select({ question: questions, version: questionVersions, source: sources })
    .from(questions)
    .innerJoin(questionVersions, isCurrentVersion)
    .leftJoin(sources, eq(sources.id, questionVersions.sourceId))
    .$dynamic()

async function withTags(
  db: Database,
  rows: Awaited<ReturnType<typeof selectQuestions>>,
): Promise<Question[]> {
  const found = await db
    .select({ questionId: questionTags.questionId, id: tags.id, name: tags.name })
    .from(questionTags)
    .innerJoin(tags, eq(tags.id, questionTags.tagId))
    .where(
      inArray(
        questionTags.questionId,
        rows.map(({ question }) => question.id),
      ),
    )
    .orderBy(tags.name)
  return rows.map(({ question, version, source }) => ({
    id: question.id,
    type: question.type,
    moduleId: question.moduleId,
    collectionId: question.collectionId,
    setId: question.setId,
    setPosition: question.setPosition,
    status: question.status,
    publishedVersionId: question.publishedVersionId,
    current: toVersion(version, source),
    tags: found
      .filter(({ questionId }) => questionId === question.id)
      .map(({ id, name }) => ({ id, name })),
    createdAt: question.createdAt.toISOString(),
    updatedAt: question.updatedAt.toISOString(),
  }))
}

function matchesSearch(search: string): SQL | undefined {
  const pattern = `%${search.replaceAll(/[\\%_]/g, '\\$&')}%`
  return or(
    sql`${questionVersions.prompt} ilike ${pattern}`,
    sql`${questionVersions.instruction} ilike ${pattern}`,
    sql`exists (
      select 1 from jsonb_array_elements(${questionVersions.options}) o
      where o ->> 'text' ilike ${pattern}
    )`,
  )
}

const sortColumns = {
  updatedAt: questions.updatedAt,
  createdAt: questions.createdAt,
  prompt: questionVersions.prompt,
  difficulty: questionVersions.difficulty,
}

export async function listQuestions(db: Database, query: QuestionListQuery) {
  const { search, moduleId, topicId, collectionId, tagId, sourceId, type, difficulty } = query
  const where = and(
    query.status ? eq(questions.status, query.status) : ne(questions.status, 'archived'),
    moduleId ? eq(questions.moduleId, moduleId) : undefined,
    collectionId ? eq(questions.collectionId, collectionId) : undefined,
    type ? eq(questions.type, type) : undefined,
    topicId ? eq(questionVersions.topicId, topicId) : undefined,
    difficulty ? eq(questionVersions.difficulty, difficulty) : undefined,
    sourceId ? eq(questionVersions.sourceId, sourceId) : undefined,
    tagId
      ? inArray(
          questions.id,
          db
            .select({ id: questionTags.questionId })
            .from(questionTags)
            .where(eq(questionTags.tagId, tagId)),
        )
      : undefined,
    search ? matchesSearch(search) : undefined,
  )
  const direction = query.order === 'asc' ? asc : desc
  const rows = await selectQuestions(db)
    .where(where)
    .orderBy(
      sql`${direction(sortColumns[query.sort])} nulls last`,
      // Questions saved together have equal dates, so this keeps each set in its order.
      questions.setId,
      questions.setPosition,
      questions.id,
    )
    .limit(query.limit)
    .offset(query.offset)
  const [counted] = await db
    .select({ total: count() })
    .from(questions)
    .innerJoin(questionVersions, isCurrentVersion)
    .where(where)
  return { items: await withTags(db, rows), total: counted?.total ?? 0 }
}

export async function getQuestion(db: Database, questionId: string): Promise<QuestionDetail> {
  const rows = await selectQuestions(db).where(eq(questions.id, questionId))
  const [question] = await withTags(db, rows)
  if (!question) throw notFound()
  const versions = await db
    .select({ version: questionVersions, source: sources })
    .from(questionVersions)
    .leftJoin(sources, eq(sources.id, questionVersions.sourceId))
    .where(eq(questionVersions.questionId, questionId))
    .orderBy(desc(questionVersions.versionNumber))
  return {
    ...question,
    versions: versions.map(({ version, source }) => toVersion(version, source)),
  }
}

export async function getSet(db: Database, setId: string): Promise<QuestionSet> {
  const [set] = await db.select().from(questionSets).where(eq(questionSets.id, setId))
  if (!set) throw notFound()
  const rows = await selectQuestions(db)
    .where(eq(questions.setId, setId))
    .orderBy(questions.setPosition)
  return {
    id: set.id,
    moduleId: set.moduleId,
    instruction: set.instruction,
    options: set.options,
    questions: await withTags(db, rows),
  }
}
