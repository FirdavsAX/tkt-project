import type {
  ImportRowResult,
  ImportRows,
  ImportSave,
  QuestionImportErrorCode,
  StartImport,
} from '@exam-prep/contracts/question-import'
import { and, eq, inArray, ne, sql } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { AppError, notFound } from '../../../core/errors'
import { schema } from '../../../db'
import { tagQuestions } from '../data/bulk'
import { requireModule } from '../data/checks'
import { isCurrentVersion } from '../data/versions'
import { createQuestions, createSet } from '../data/write'
import { contentHash } from '../domain/content'
import { fold, groupBy, type ImportSource, type PlannedRow, planRows } from '../domain/import-rows'

const { importBatches, questions, questionVersions, sources, topics } = schema

type CheckedRow = PlannedRow & { contentHash: string }

async function examine(db: Database, { moduleId, rows }: ImportRows): Promise<CheckedRow[]> {
  await requireModule(db, moduleId)
  const moduleTopics = await db
    .select({ id: topics.id, title: topics.title })
    .from(topics)
    .where(eq(topics.moduleId, moduleId))
  const planned = planRows(rows, new Map(moduleTopics.map(({ id, title }) => [fold(title), id])))
  return Promise.all(
    planned.map(async (row) => ({ ...row, contentHash: await contentHash(row.content) })),
  )
}

const toResult = ({ row, problems, warnings, contentHash }: CheckedRow): ImportRowResult => ({
  row,
  problems,
  warnings,
  contentHash,
})

export async function checkRows(db: Database, input: ImportRows): Promise<ImportRowResult[]> {
  const rows = await examine(db, input)
  const hashes = rows.map((row) => row.contentHash)
  const found = await db
    .selectDistinct({ contentHash: questionVersions.contentHash })
    .from(questions)
    .innerJoin(questionVersions, isCurrentVersion)
    .where(and(inArray(questionVersions.contentHash, hashes), ne(questions.status, 'archived')))
  const inBank = new Set(found.map((version) => version.contentHash))
  return rows
    .map(toResult)
    .map((row) =>
      inBank.has(row.contentHash) ? { ...row, warnings: ['duplicate', ...row.warnings] } : row,
    )
}

export async function startImport(db: Database, input: StartImport, userId: string) {
  const id = crypto.randomUUID()
  await db.insert(importBatches).values({ ...input, id, savedRows: 0, createdBy: userId })
  return { id }
}

/** Saves the rows without problems as drafts. The caller makes sure a repeated chunk runs once. */
export async function saveRows(
  tx: Database,
  importBatchId: string,
  input: ImportRows,
  userId: string,
): Promise<ImportSave> {
  const rows = await examine(tx, input)
  const valid = rows.filter(({ problems }) => problems.length === 0)
  await countSaved(tx, importBatchId, valid.length, userId)

  const sourceIds = await findOrCreateSources(tx, valid)
  const contents = valid.map((row) => ({
    ...row,
    content: {
      ...row.content,
      sourceId: row.source && (sourceIds.get(sourceKey(row.source)) ?? null),
    },
  }))
  const options = { userId, importBatchId }
  const { moduleId } = input

  const single = contents.filter(({ setKey }) => setKey === null)
  if (single.length > 0) {
    const ids = await createQuestions(
      tx,
      moduleId,
      single.map(({ content }) => content),
      options,
    )
    const tagged = single.map(({ tags }, index) => ({ id: ids[index] ?? '', tags }))
    // Rows of a file mostly share their tags, so this takes few queries.
    for (const group of groupBy(tagged, ({ tags }) => JSON.stringify(tags)).values()) {
      await addTags(
        tx,
        group.map(({ id }) => id),
        group[0]?.tags ?? [],
      )
    }
  }

  const sets = groupBy(
    contents.filter(({ setKey }) => setKey !== null),
    ({ setKey }) => setKey,
  )
  for (const set of sets.values()) {
    const [first] = set
    if (!first) continue
    const setId = await createSet(
      tx,
      {
        moduleId,
        instruction: first.content.instruction ?? '',
        options: first.content.options,
        questions: set.map(({ content }) => content),
      },
      options,
    )
    const members = await tx
      .select({ id: questions.id })
      .from(questions)
      .where(eq(questions.setId, setId))
    // Tags belong to a whole set, as in the bulk action.
    await addTags(
      tx,
      members.map(({ id }) => id),
      [...new Set(set.flatMap(({ tags }) => tags))],
    )
  }

  return {
    savedRows: valid.length,
    refused: rows.filter(({ problems }) => problems.length > 0).map(toResult),
  }
}

async function addTags(tx: Database, questionIds: string[], add: string[]) {
  if (add.length > 0) await tagQuestions(tx, { questionIds, add, remove: [] })
}

/** Also locks the import, so its chunks are saved one after another. */
async function countSaved(tx: Database, importId: string, count: number, userId: string) {
  const [batch] = await tx
    .select()
    .from(importBatches)
    .where(and(eq(importBatches.id, importId), eq(importBatches.createdBy, userId)))
    .for('update')
  if (!batch) throw notFound()
  if (batch.savedRows + count > batch.totalRows) {
    const code: QuestionImportErrorCode = 'import_rows_exceeded'
    throw new AppError(409, code, 'The import has fewer rows')
  }
  await tx
    .update(importBatches)
    .set({ savedRows: sql`${importBatches.savedRows} + ${count}` })
    .where(eq(importBatches.id, importId))
}

const sourceKey = ({ title, author, url }: ImportSource) => JSON.stringify([title, author, url])

async function findOrCreateSources(tx: Database, rows: PlannedRow[]) {
  const named = new Map(
    rows.flatMap(({ source }) => (source ? [[sourceKey(source), source] as const] : [])),
  )
  const ids = new Map<string, string>()
  if (named.size === 0) return ids
  const known = await tx
    .select()
    .from(sources)
    .where(
      sql`${sources.title} in ${[...named.values()].map(({ title }) => title ?? '')}
        or ${sources.author} in ${[...named.values()].map(({ author }) => author ?? '')}`,
    )
    .orderBy(sources.createdAt)
  for (const source of known) {
    const key = sourceKey(source)
    if (named.has(key) && !ids.has(key)) ids.set(key, source.id)
  }
  const missing = [...named].filter(([key]) => !ids.has(key))
  if (missing.length > 0) {
    const created = missing.map(([key, source]) => ({ key, ...source, id: crypto.randomUUID() }))
    await tx.insert(sources).values(created.map(({ key: _, ...source }) => source))
    for (const { key, id } of created) ids.set(key, id)
  }
  return ids
}
