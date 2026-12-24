import type { QuestionDetail } from '@exam-prep/contracts/question-bank'
import type { ImportRow, ImportRowResult, ImportSave } from '@exam-prep/contracts/question-import'
import { eq } from 'drizzle-orm'
import { beforeAll, beforeEach, expect, test } from 'vitest'
import type { CurrentUser } from '../../../core/services'
import { createTestApp, createTestUser } from '../../../core/testing'
import { schema } from '../../../db'
import { seed } from '../../../db/seed/seed'
import { createTestDatabase, type TestDatabase } from '../../../db/testing'

const unknownId = '00000000-0000-4000-8000-000000000001'

let db: TestDatabase
let request: ReturnType<typeof createTestApp>['request']
let methodist: CurrentUser
let moduleId: string

beforeAll(async () => {
  db = await createTestDatabase()
  await seed(db)
  request = createTestApp({ db }).request
  methodist = await createTestUser(db, 'methodist')
  const [module] = await db.select().from(schema.modules).orderBy(schema.modules.position)
  moduleId = module?.id ?? ''
  await db.insert(schema.topics).values({ moduleId, title: 'Grammar' })
}, 30_000)

beforeEach(async () => {
  await db.update(schema.questions).set({ status: 'archived' })
})

async function post<T>(
  path: string,
  json: unknown,
  { status = 200, key = crypto.randomUUID() as string, user = methodist } = {},
): Promise<T> {
  const response = await request(`/v1/question-bank/imports${path}`, {
    method: 'POST',
    user,
    json,
    headers: { 'idempotency-key': key },
  })
  const body = await response.json()
  expect({ status: response.status, body }).toMatchObject({ status })
  return body as T
}

const row = (number: number, changes: Partial<ImportRow> = {}): ImportRow => ({
  row: number,
  set: '',
  instruction: '',
  prompt: `Question ${number}`,
  options: ['run', 'table'],
  correct: 'B',
  explanation: 'Because.',
  topic: 'grammar',
  difficulty: 'easy',
  original: 'yes',
  sourceTitle: '',
  sourceAuthor: '',
  sourceUrl: '',
  tags: '',
  ...changes,
})
const check = async (rows: ImportRow[]) =>
  (await post<{ rows: ImportRowResult[] }>('/check', { moduleId, rows })).rows
const start = async (totalRows: number) =>
  (await post<{ id: string }>('', { fileName: 'bank.xlsx', totalRows }, { status: 201 })).id
const save = (id: string, rows: ImportRow[], options = {}) =>
  post<ImportSave>(`/${id}/rows`, { moduleId, rows }, options)
const imported = (id: string) =>
  db.select().from(schema.questions).where(eq(schema.questions.importBatchId, id))
const savedRows = async (id: string) => {
  const [batch] = await db
    .select()
    .from(schema.importBatches)
    .where(eq(schema.importBatches.id, id))
  return batch?.savedRows
}

test('students and guests are refused', async () => {
  const student = await createTestUser(db, 'student')
  for (const path of ['/check', '', `/${unknownId}/rows`]) {
    const url = `/v1/question-bank/imports${path}`
    const refused = await request(url, { method: 'POST', user: student })
    const guest = await request(url, { method: 'POST' })
    expect([path, refused.status, guest.status]).toEqual([path, 403, 401])
  }
})

test('checking reports each row and saves nothing', async () => {
  const before = await db.$count(schema.questions)
  const results = await check([row(2), row(5, { correct: 'D' }), row(9, { topic: 'Nothing' })])
  expect(results.map(({ row, problems }) => [row, problems])).toEqual([
    [2, []],
    [5, ['correct_not_an_option']],
    [9, ['topic_unknown']],
  ])
  expect(await db.$count(schema.questions)).toBe(before)
})

test('only rows without problems become drafts', async () => {
  const id = await start(3)
  const result = await save(id, [row(2), row(3, { prompt: '' }), row(4)])
  expect(result).toMatchObject({
    savedRows: 2,
    refused: [{ row: 3, problems: ['prompt_missing'] }],
  })
  const saved = await imported(id)
  expect(saved.map(({ status, createdBy }) => [status, createdBy])).toEqual([
    ['draft', methodist.id],
    ['draft', methodist.id],
  ])
  expect(await savedRows(id)).toBe(2)
})

test('a chunk sent again does not repeat its questions', async () => {
  const id = await start(1)
  const first = await save(id, [row(2)], { key: 'chunk-1' })
  expect(await save(id, [row(2)], { key: 'chunk-1' })).toEqual(first)
  expect(await imported(id)).toHaveLength(1)
  expect(await savedRows(id)).toBe(1)
})

test('warns about a question that is already in the bank', async () => {
  const rows = [row(2, { prompt: 'Seen  BEFORE', options: ['table', 'run'] })]
  expect((await check(rows))[0]?.warnings).toEqual([])
  await save(await start(1), [row(2, { prompt: 'Seen before' })])
  expect((await check(rows))[0]).toMatchObject({ problems: [], warnings: ['duplicate'] })
  await db.update(schema.questions).set({ status: 'archived' })
  expect((await check(rows))[0]?.warnings).toEqual([])
})

test('a matching set is saved whole, in order and with shared options', async () => {
  const id = await start(5)
  const inSet = (set: string) => ({ set, options: [], original: '' })
  const result = await save(id, [
    row(2, { ...inSet('good'), options: ['x', 'y', 'z'], instruction: 'Match', tags: 'one' }),
    row(3, { ...inSet('bad'), options: ['x', 'y'] }),
    row(4, { ...inSet('good'), tags: 'two' }),
    row(5, { ...inSet('bad'), correct: 'Z' }),
  ])
  expect(result).toMatchObject({
    savedRows: 2,
    refused: [
      { row: 3, problems: ['set_has_problems'] },
      { row: 5, problems: ['correct_not_an_option'] },
    ],
  })
  const saved = (await imported(id)).toSorted((a, b) => a.setPosition - b.setPosition)
  expect(new Set(saved.map(({ setId }) => setId)).size).toBe(1)
  for (const [index, prompt] of ['Question 2', 'Question 4'].entries()) {
    const response = await request(`/v1/question-bank/questions/${saved[index]?.id}`, {
      user: methodist,
    })
    const question = (await response.json()) as QuestionDetail
    expect(question.type).toBe('matching')
    expect(question.current).toMatchObject({ prompt, instruction: 'Match' })
    expect(question.current.options).toHaveLength(3)
    expect(question.tags.map(({ name }) => name).sort()).toEqual(['one', 'two'])
  }
})

test('rows with the same source share it, also with an earlier import', async () => {
  const source = { sourceTitle: 'Book', sourceAuthor: 'Author', sourceUrl: 'https://example.com' }
  await save(await start(3), [row(2, source), row(3, source), row(4, { sourceTitle: 'Book' })])
  await save(await start(1), [row(5, source)])
  const found = await db.select().from(schema.sources).where(eq(schema.sources.title, 'Book'))
  expect(found.map(({ author }) => author).sort()).toEqual(['Author', null])
})

test('an import takes no more rows than it was started with, and only from its owner', async () => {
  const id = await start(1)
  expect(await save(id, [row(2), row(3)], { status: 409 })).toMatchObject({
    error: { code: 'import_rows_exceeded' },
  })
  const other = await createTestUser(db, 'methodist')
  await save(id, [row(2)], { status: 404, user: other })
  await save(unknownId, [row(2)], { status: 404 })
  expect(await imported(id)).toHaveLength(0)
})
